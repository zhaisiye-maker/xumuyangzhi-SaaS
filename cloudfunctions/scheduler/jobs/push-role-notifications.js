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

function canReceiveForFarm(binding, farmId) {
  const scopeFarmIds = normalizeArray(binding.farmIds);
  return !scopeFarmIds.length || !farmId || scopeFarmIds.includes(farmId);
}

function matchesSchedule(rule, scheduleType) {
  return String((rule || {}).scheduleType || 'REALTIME').toUpperCase() === scheduleType;
}

function matchesSeverity(rule, severity) {
  const scope = normalizeArray((rule || {}).severityScope).map((item) => String(item).toUpperCase());
  if (!scope.length) {
    return true;
  }
  return scope.includes(String(severity || '').toUpperCase());
}

function matchesNotifyRoles(notifyRoles, role) {
  const roles = normalizeArray(notifyRoles).map((item) => String(item || '').trim().toUpperCase());
  const currentRole = String(role || '').trim().toUpperCase();
  if (!roles.length || !currentRole) {
    return true;
  }
  return roles.includes('ALL') || roles.includes(currentRole);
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
    farmId: payload.farmId || '',
    unitId: payload.unitId || '',
    read: false,
    priority: payload.priority || 'MEDIUM',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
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

function mergeCounters(counters = []) {
  return counters.reduce((result, item) => {
    const counter = item || createDeliveryCounter();
    result.attempts += counter.attempts || 0;
    result.successCount += counter.successCount || 0;
    result.failureCount += counter.failureCount || 0;
    result.skippedCount += counter.skippedCount || 0;
    Object.keys(counter.statusCounts || {}).forEach((status) => {
      result.statusCounts[status] = (result.statusCounts[status] || 0) + (counter.statusCounts[status] || 0);
    });
    return result;
  }, createDeliveryCounter());
}

module.exports = async function pushRoleNotifications(db) {
  const [rules, bindings, memberships, alerts, tasks, adviceRecords] = await Promise.all([
    listAllDocs(db, 'notification_rules', { enabled: true }, { batchSize: 100 }),
    listAllDocs(db, 'message_bindings', { status: 'ACTIVE' }, { batchSize: 100 }),
    listAllDocs(db, 'tenant_memberships', { status: 'ACTIVE' }, { batchSize: 100 }),
    listAllDocs(db, 'alerts', { status: 'OPEN' }, { batchSize: 100 }),
    listAllDocs(db, 'tasks', {}, { batchSize: 100 }),
    listAllDocs(db, 'ai_advice_records', {}, { orderByField: 'generatedAt', orderByDirection: 'desc', batchSize: 100 }),
  ]);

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

  const alertDelivery = createDeliveryCounter();
  const taskDelivery = createDeliveryCounter();
  const adviceDelivery = createDeliveryCounter();
  const targetCounts = {
    alerts: 0,
    tasks: 0,
    adviceRecords: 0,
  };
  const unmatchedTargets = {
    alerts: 0,
    tasks: 0,
    adviceRecords: 0,
  };
  let bindingsWithoutRealtimeRule = 0;

  for (const binding of bindingViews) {
    const candidateRules = rules.filter((rule) => rule.tenantId === binding.tenantId && rule.role === binding.role && matchesSchedule(rule, 'REALTIME'));
    if (!candidateRules.length) {
      bindingsWithoutRealtimeRule += 1;
      continue;
    }

    const scopedAlerts = alerts.filter((item) => item.tenantId === binding.tenantId && canReceiveForFarm(binding, item.farmId) && matchesNotifyRoles(item.notifyRoles, binding.role));
    targetCounts.alerts += scopedAlerts.length;
    for (const alert of scopedAlerts) {
      const matchedRules = candidateRules.filter((rule) => rule.eventType === 'ALERT' && matchesSeverity(rule, alert.severity));
      if (!matchedRules.length) {
        unmatchedTargets.alerts += 1;
        continue;
      }

      const message = buildMessage(binding, 'ALERT', {
        bizId: alert._id,
        farmId: alert.farmId,
        unitId: alert.unitId,
        title: alert.title || '预警提醒',
        content: alert.message || alert.suggestion || '请进入小程序处理预警。',
        priority: alert.severity || 'MEDIUM',
      });

      for (const rule of matchedRules) {
        const result = await deliverByRule(db, binding, rule, message);
        recordDelivery(alertDelivery, result);
      }
    }

    const scopedTasks = tasks.filter((item) => item.tenantId === binding.tenantId && canReceiveForFarm(binding, item.farmId) && (item.assigneeOpenid ? item.assigneeOpenid === binding.openid : item.role === binding.role) && !['DONE', 'CLOSED'].includes(item.status));
    targetCounts.tasks += scopedTasks.length;
    for (const task of scopedTasks) {
      const matchedRules = candidateRules.filter((rule) => rule.eventType === 'TASK');
      if (!matchedRules.length) {
        unmatchedTargets.tasks += 1;
        continue;
      }

      const message = buildMessage(binding, 'TASK', {
        bizId: task._id,
        farmId: task.farmId,
        unitId: task.unitId,
        title: task.title || '待办提醒',
        content: task.description || task.note || '请及时处理当前任务。',
        priority: task.priority || 'MEDIUM',
      });

      for (const rule of matchedRules) {
        const result = await deliverByRule(db, binding, rule, message);
        recordDelivery(taskDelivery, result);
      }
    }

    const matchedAdvice = adviceRecords.find((item) => item.tenantId === binding.tenantId && canReceiveForFarm(binding, item.farmId));
    if (!matchedAdvice) {
      continue;
    }

    targetCounts.adviceRecords += 1;
    const matchedRules = candidateRules.filter((rule) => rule.eventType === 'AI_DIGEST' && matchesSeverity(rule, matchedAdvice.riskLevel));
    if (!matchedRules.length) {
      unmatchedTargets.adviceRecords += 1;
      continue;
    }

    const topAdvice = (matchedAdvice.structuredAdvice || [])[0] || {};
    const message = buildMessage(binding, 'AI_DIGEST', {
      bizId: matchedAdvice._id,
      farmId: matchedAdvice.farmId,
      unitId: matchedAdvice.unitId,
      title: 'AI 风险研判',
      content: topAdvice.title || '系统识别到风险波动，请尽快查看 AI 建议。',
      priority: matchedAdvice.riskLevel || 'HIGH',
    });
    for (const rule of matchedRules) {
      const result = await deliverByRule(db, binding, rule, message);
      recordDelivery(adviceDelivery, result);
    }
  }

  const overallDelivery = mergeCounters([alertDelivery, taskDelivery, adviceDelivery]);
  const sourceCounts = {
    rules: rules.length,
    bindings: bindings.length,
    memberships: memberships.length,
    alerts: alerts.length,
    tasks: tasks.length,
    adviceRecords: adviceRecords.length,
  };

  return createJobResult({
    stats: {
      scannedCount: targetCounts.alerts + targetCounts.tasks + targetCounts.adviceRecords,
      processedCount: overallDelivery.attempts,
      successCount: overallDelivery.successCount,
      failureCount: overallDelivery.failureCount,
      skippedCount: overallDelivery.skippedCount + unmatchedTargets.alerts + unmatchedTargets.tasks + unmatchedTargets.adviceRecords + bindingsWithoutRealtimeRule,
    },
    steps: [
      {
        name: 'load-realtime-notification-sources',
        scannedCount: Object.values(sourceCounts).reduce((total, value) => total + value, 0),
        processedCount: bindingViews.length,
        successCount: bindingViews.length,
        skippedCount: bindingsWithoutRealtimeRule,
        note: `bindingsWithoutRealtimeRule=${bindingsWithoutRealtimeRule}`,
      },
      {
        name: 'deliver-alert-notifications',
        scannedCount: targetCounts.alerts,
        processedCount: alertDelivery.attempts,
        successCount: alertDelivery.successCount,
        failureCount: alertDelivery.failureCount,
        skippedCount: alertDelivery.skippedCount + unmatchedTargets.alerts,
        note: `unmatchedTargets=${unmatchedTargets.alerts}`,
      },
      {
        name: 'deliver-task-notifications',
        scannedCount: targetCounts.tasks,
        processedCount: taskDelivery.attempts,
        successCount: taskDelivery.successCount,
        failureCount: taskDelivery.failureCount,
        skippedCount: taskDelivery.skippedCount + unmatchedTargets.tasks,
        note: `unmatchedTargets=${unmatchedTargets.tasks}`,
      },
      {
        name: 'deliver-ai-digest-notifications',
        scannedCount: targetCounts.adviceRecords,
        processedCount: adviceDelivery.attempts,
        successCount: adviceDelivery.successCount,
        failureCount: adviceDelivery.failureCount,
        skippedCount: adviceDelivery.skippedCount + unmatchedTargets.adviceRecords,
        note: `unmatchedTargets=${unmatchedTargets.adviceRecords}`,
      },
    ],
    warnings: [
      bindingsWithoutRealtimeRule ? {
        code: 'REALTIME_RULE_MISSING',
        message: '部分消息绑定没有可用的实时推送规则。',
        count: bindingsWithoutRealtimeRule,
      } : null,
      unmatchedTargets.alerts ? {
        code: 'ALERT_TARGET_UNMATCHED',
        message: '部分预警未命中可投递规则。',
        count: unmatchedTargets.alerts,
      } : null,
      unmatchedTargets.tasks ? {
        code: 'TASK_TARGET_UNMATCHED',
        message: '部分任务未命中可投递规则。',
        count: unmatchedTargets.tasks,
      } : null,
      unmatchedTargets.adviceRecords ? {
        code: 'AI_DIGEST_TARGET_UNMATCHED',
        message: '部分 AI 研判未命中可投递规则。',
        count: unmatchedTargets.adviceRecords,
      } : null,
    ].filter(Boolean),
    metadata: {
      sourceCounts,
      targetCounts,
      deliveryStatus: overallDelivery.statusCounts,
      deliveryByEvent: {
        ALERT: alertDelivery.statusCounts,
        TASK: taskDelivery.statusCounts,
        AI_DIGEST: adviceDelivery.statusCounts,
      },
    },
  });
};
