const { deliverByRule, nowIso } = require('../lib/notification');

function normalizeArray(value) {
  if (Array.isArray(value)) {
    return value.filter(Boolean);
  }
  if (value === undefined || value === null || value === '') {
    return [];
  }
  return [value].filter(Boolean);
}

function canReceive(binding, snapshot) {
  const farmIds = normalizeArray(binding.farmIds);
  if (!snapshot.farmId || !farmIds.length) {
    return true;
  }
  return farmIds.includes(snapshot.farmId);
}

module.exports = async function pushDailyReport(db) {
  const [rulesResult, bindingsResult, membershipsResult, snapshotsResult] = await Promise.all([
    db.collection('notification_rules').where({ enabled: true, eventType: 'DAILY_REPORT' }).limit(100).get(),
    db.collection('message_bindings').where({ status: 'ACTIVE' }).limit(200).get(),
    db.collection('tenant_memberships').where({ status: 'ACTIVE' }).limit(200).get(),
    db.collection('report_snapshots').where({ snapshotType: 'DAILY' }).orderBy('dateKey', 'desc').limit(200).get(),
  ]);

  const rules = rulesResult.data || [];
  const bindings = bindingsResult.data || [];
  const memberships = membershipsResult.data || [];
  const snapshots = snapshotsResult.data || [];
  const membershipMap = memberships.reduce((result, item) => {
    result[`${item.tenantId}__${item.openid}`] = item;
    return result;
  }, {});

  let delivered = 0;
  for (const binding of bindings) {
    const membership = membershipMap[`${binding.tenantId}__${binding.openid}`] || {};
    const role = membership.role || binding.role || 'TECHNICIAN';
    const candidateRules = rules.filter((rule) => rule.tenantId === binding.tenantId && rule.role === role);
    if (!candidateRules.length) {
      continue;
    }
    const targetSnapshot = snapshots.find((item) => item.tenantId === binding.tenantId && canReceive({ ...binding, farmIds: membership.farmIds || [] }, item));
    if (!targetSnapshot) {
      continue;
    }
    const summary = targetSnapshot.summary || {};
    const message = {
      _id: `daily_report__${binding.tenantId}__${binding.openid}__${targetSnapshot._id}`,
      tenantId: binding.tenantId,
      receiverOpenid: binding.openid,
      receiverRole: role,
      title: targetSnapshot.scopeType === 'TENANT' ? '企业日报已生成' : `${summary.farmName || '场区'}日报已生成`,
      content: `开放预警 ${summary.openAlertCount || 0} 条，完成率 ${(summary.taskCompletionRate || 0) * 100}% ，最新利润 ${summary.latestProfit || 0} 元。`,
      eventType: 'DAILY_REPORT',
      bizId: targetSnapshot._id,
      read: false,
      priority: 'MEDIUM',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    for (const rule of candidateRules) {
      await deliverByRule(db, { ...binding, role, farmIds: membership.farmIds || [], miniprogramAppId: binding.miniprogramAppId || '' }, rule, message);
      delivered += 1;
    }
  }

  return {
    delivered,
    rules: rules.length,
    snapshots: snapshots.length,
  };
};
