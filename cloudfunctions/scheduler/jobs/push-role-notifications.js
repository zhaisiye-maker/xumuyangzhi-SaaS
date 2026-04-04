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

function canReceiveForFarm(binding, farmId) {
  const scopeFarmIds = normalizeArray(binding.farmIds);
  return !scopeFarmIds.length || !farmId || scopeFarmIds.includes(farmId);
}

function buildMessage(binding, eventType, payload) {
  return {
    _id: `${eventType.toLowerCase()}__${binding.tenantId}__${binding.openid}__${payload.bizId}`,
    tenantId: binding.tenantId,
    receiverOpenid: binding.openid,
    receiverRole: binding.role,
    title: payload.title,
    content: payload.content,
    eventType,
    bizId: payload.bizId,
    read: false,
    priority: payload.priority || 'MEDIUM',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

module.exports = async function pushRoleNotifications(db) {
  const [rulesResult, bindingsResult, membershipsResult, alertsResult, tasksResult, aiResult] = await Promise.all([
    db.collection('notification_rules').where({ enabled: true }).limit(200).get(),
    db.collection('message_bindings').where({ status: 'ACTIVE' }).limit(200).get(),
    db.collection('tenant_memberships').where({ status: 'ACTIVE' }).limit(200).get(),
    db.collection('alerts').where({ status: 'OPEN' }).limit(50).get(),
    db.collection('tasks').limit(50).get(),
    db.collection('ai_advice_records').orderBy('generatedAt', 'desc').limit(20).get(),
  ]);
  const rules = rulesResult.data || [];
  const bindings = bindingsResult.data || [];
  const memberships = membershipsResult.data || [];
  const alerts = alertsResult.data || [];
  const tasks = tasksResult.data || [];
  const adviceRecords = aiResult.data || [];
  const membershipMap = memberships.reduce((result, item) => {
    result[`${item.tenantId}__${item.openid}`] = item;
    return result;
  }, {});
  const bindingViews = bindings.map((item) => {
    const membership = membershipMap[`${item.tenantId}__${item.openid}`] || {};
    return {
      ...item,
      role: membership.role || item.role || 'TECHNICIAN',
      farmIds: membership.farmIds || item.farmIds || [],
      miniprogramAppId: item.miniprogramAppId || '',
    };
  });

  let deliveryCount = 0;
  for (const binding of bindingViews) {
    const candidateRules = rules.filter((rule) => rule.tenantId === binding.tenantId && rule.role === binding.role);
    for (const alert of alerts.filter((item) => item.tenantId === binding.tenantId && canReceiveForFarm(binding, item.farmId))) {
      const matchedRules = candidateRules.filter((rule) => rule.eventType === 'ALERT');
      const message = buildMessage(binding, 'ALERT', {
        bizId: alert._id,
        title: alert.title || '预警提醒',
        content: alert.message || alert.suggestion || '请进入小程序处理预警。',
        priority: alert.severity || 'MEDIUM',
      });
      for (const rule of matchedRules) {
        await deliverByRule(db, binding, rule, message);
        deliveryCount += 1;
      }
    }
    const targetTasks = tasks.filter((item) => item.tenantId === binding.tenantId && canReceiveForFarm(binding, item.farmId) && (item.assigneeOpenid ? item.assigneeOpenid === binding.openid : item.role === binding.role) && !['DONE', 'CLOSED'].includes(item.status));
    for (const task of targetTasks) {
      const matchedRules = candidateRules.filter((rule) => rule.eventType === 'TASK');
      const message = buildMessage(binding, 'TASK', {
        bizId: task._id,
        title: task.title || '待办提醒',
        content: task.description || task.note || '请及时处理当前任务。',
        priority: task.priority || 'MEDIUM',
      });
      for (const rule of matchedRules) {
        await deliverByRule(db, binding, rule, message);
        deliveryCount += 1;
      }
    }
    const highAdvice = adviceRecords.find((item) => item.tenantId === binding.tenantId && item.riskLevel === 'HIGH' && canReceiveForFarm(binding, item.farmId));
    if (highAdvice) {
      const matchedRules = candidateRules.filter((rule) => rule.eventType === 'AI_DIGEST');
      const topAdvice = (highAdvice.structuredAdvice || [])[0] || {};
      const message = buildMessage(binding, 'AI_DIGEST', {
        bizId: highAdvice._id,
        title: 'AI 风险研判',
        content: topAdvice.title || '系统识别到高风险波动，请尽快查看 AI 建议。',
        priority: highAdvice.riskLevel || 'HIGH',
      });
      for (const rule of matchedRules) {
        await deliverByRule(db, binding, rule, message);
        deliveryCount += 1;
      }
    }
  }

  return {
    bindings: bindingViews.length,
    deliveries: deliveryCount,
  };
};
