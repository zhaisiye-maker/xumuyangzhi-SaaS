const { createJobResult } = require('../lib/job-runner');
const { deliverByRule, nowIso } = require('../lib/notification');
const { listAllDocs } = require('../lib/query');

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

function findTargetSnapshot(snapshots = [], binding = {}) {
  const tenantSnapshots = snapshots.filter((item) => item.tenantId === binding.tenantId);
  if (!tenantSnapshots.length) {
    return null;
  }
  const farmIds = normalizeArray(binding.farmIds);
  if (farmIds.length) {
    return tenantSnapshots.find((item) => item.farmId && farmIds.includes(item.farmId))
      || tenantSnapshots.find((item) => !item.farmId)
      || null;
  }
  return tenantSnapshots.find((item) => !item.farmId) || tenantSnapshots[0] || null;
}

function createDeliveryCounter() {
  return {
    attempts: 0,
    successCount: 0,
    failureCount: 0,
    skippedCount: 0,
    statusCounts: {
      SUCCESS: 0,
      FAILED: 0,
      SKIPPED: 0,
    },
  };
}

function recordDelivery(counter, result = {}) {
  const status = String(result.status || '').trim().toUpperCase() || 'SKIPPED';
  counter.attempts += 1;
  if (status === 'SUCCESS') {
    counter.successCount += 1;
  } else if (status === 'FAILED') {
    counter.failureCount += 1;
  } else {
    counter.skippedCount += 1;
  }
  counter.statusCounts[status] = (counter.statusCounts[status] || 0) + 1;
}

module.exports = async function pushDailyReport(db) {
  const latestSnapshotResult = await db.collection('report_snapshots')
    .where({ snapshotType: 'DAILY' })
    .orderBy('dateKey', 'desc')
    .limit(1)
    .get();
  const latestDateKey = ((((latestSnapshotResult || {}).data) || [])[0] || {}).dateKey || '';

  const [rules, bindings, memberships, snapshots] = await Promise.all([
    listAllDocs(db, 'notification_rules', { enabled: true, eventType: 'DAILY_REPORT' }, { batchSize: 100 }),
    listAllDocs(db, 'message_bindings', { status: 'ACTIVE' }, { batchSize: 100 }),
    listAllDocs(db, 'tenant_memberships', { status: 'ACTIVE' }, { batchSize: 100 }),
    latestDateKey
      ? listAllDocs(db, 'report_snapshots', { snapshotType: 'DAILY', dateKey: latestDateKey }, { batchSize: 100 })
      : Promise.resolve([]),
  ]);

  const membershipMap = memberships.reduce((result, item) => {
    result[`${item.tenantId}__${item.openid}`] = item;
    return result;
  }, {});

  const deliveryCounter = createDeliveryCounter();
  let candidateBindingCount = 0;
  let bindingsWithoutRule = 0;
  let bindingsWithoutSnapshot = 0;

  for (const binding of bindings) {
    const membership = membershipMap[`${binding.tenantId}__${binding.openid}`] || {};
    const role = membership.role || binding.role || 'TECHNICIAN';
    const bindingView = { ...binding, role, farmIds: membership.farmIds || [], miniprogramAppId: binding.miniprogramAppId || '' };
    const candidateRules = rules.filter((rule) => rule.tenantId === binding.tenantId && rule.role === role && String(rule.scheduleType || 'DAILY').toUpperCase() === 'DAILY');

    if (!candidateRules.length) {
      bindingsWithoutRule += 1;
      continue;
    }

    candidateBindingCount += 1;
    const targetSnapshot = findTargetSnapshot(snapshots, bindingView);
    if (!targetSnapshot || !canReceive(bindingView, targetSnapshot)) {
      bindingsWithoutSnapshot += 1;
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
      farmId: targetSnapshot.farmId || '',
      unitId: '',
      read: false,
      priority: 'MEDIUM',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };

    for (const rule of candidateRules) {
      const result = await deliverByRule(db, bindingView, rule, message);
      recordDelivery(deliveryCounter, result);
    }
  }

  const sourceCounts = {
    rules: rules.length,
    bindings: bindings.length,
    memberships: memberships.length,
    snapshots: snapshots.length,
  };

  return createJobResult({
    stats: {
      scannedCount: bindings.length,
      processedCount: deliveryCounter.attempts,
      successCount: deliveryCounter.successCount,
      failureCount: deliveryCounter.failureCount,
      skippedCount: deliveryCounter.skippedCount + bindingsWithoutRule + bindingsWithoutSnapshot,
    },
    steps: [
      {
        name: 'load-daily-report-sources',
        scannedCount: Object.values(sourceCounts).reduce((total, value) => total + value, 0),
        processedCount: Object.values(sourceCounts).reduce((total, value) => total + value, 0),
        successCount: Object.values(sourceCounts).reduce((total, value) => total + value, 0),
        note: latestDateKey ? `dateKey=${latestDateKey}` : '未找到最新日报快照日期。',
      },
      {
        name: 'match-daily-report-targets',
        scannedCount: bindings.length,
        processedCount: candidateBindingCount,
        successCount: candidateBindingCount - bindingsWithoutSnapshot,
        skippedCount: bindingsWithoutRule + bindingsWithoutSnapshot,
        note: `missingRules=${bindingsWithoutRule}; missingSnapshots=${bindingsWithoutSnapshot}`,
      },
      {
        name: 'deliver-daily-reports',
        scannedCount: deliveryCounter.attempts,
        processedCount: deliveryCounter.attempts,
        successCount: deliveryCounter.successCount,
        failureCount: deliveryCounter.failureCount,
        skippedCount: deliveryCounter.skippedCount,
      },
    ],
    warnings: [
      !latestDateKey ? {
        code: 'DAILY_REPORT_SNAPSHOT_MISSING',
        message: '当前没有可发送的日报快照。',
        count: 1,
      } : null,
      bindingsWithoutRule ? {
        code: 'DAILY_REPORT_RULE_MISS',
        message: '部分消息绑定未命中日报推送规则。',
        count: bindingsWithoutRule,
      } : null,
      bindingsWithoutSnapshot ? {
        code: 'DAILY_REPORT_TARGET_MISS',
        message: '部分消息绑定未找到可投递的日报快照。',
        count: bindingsWithoutSnapshot,
      } : null,
    ].filter(Boolean),
    metadata: {
      latestDateKey,
      sourceCounts,
      candidateBindingCount,
      deliveryStatus: deliveryCounter.statusCounts,
    },
  });
};
