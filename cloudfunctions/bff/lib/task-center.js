const { COLLECTIONS, buildId, putDoc, safeGet, updateDoc } = require('./db');
const { normalizeArray, sanitizeText } = require('./validator');

function buildAlertTaskId(alertId) {
  return buildId('task', 'alert', alertId);
}

function resolveTaskRole(alert = {}) {
  const notifyRoles = normalizeArray(alert.notifyRoles).map((item) => String(item).trim().toUpperCase());
  const severity = sanitizeText(alert.severity, 'MEDIUM').toUpperCase();

  if (!notifyRoles.length) {
    return severity === 'HIGH' ? 'MANAGER' : 'TECHNICIAN';
  }

  const preferred = severity === 'HIGH'
    ? ['MANAGER', 'TECHNICIAN', 'OWNER', 'ALL']
    : ['TECHNICIAN', 'MANAGER', 'OWNER', 'ALL'];

  return preferred.find((role) => notifyRoles.includes(role)) || notifyRoles[0];
}

function buildDueAt(severity) {
  const hoursMap = {
    HIGH: 2,
    MEDIUM: 8,
    LOW: 24,
  };

  const hours = hoursMap[sanitizeText(severity, 'MEDIUM').toUpperCase()] || 12;
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

function buildTaskPayload(alert, existingTask) {
  const severity = sanitizeText(alert.severity, 'MEDIUM').toUpperCase();
  const currentStatus = sanitizeText(existingTask && existingTask.status, 'OPEN').toUpperCase();

  return {
    tenantId: alert.tenantId,
    farmId: alert.farmId,
    unitId: alert.unitId,
    speciesCode: sanitizeText(alert.speciesCode),
    source: 'ALERT',
    alertId: alert._id,
    role: resolveTaskRole({ ...alert, severity }),
    priority: severity,
    title: sanitizeText(alert.taskTitle, `现场核查：${sanitizeText(alert.title, '阈值预警')}`),
    description: sanitizeText(alert.message || alert.suggestion, '请核查现场、补充处置记录，并完成闭环。'),
    note: sanitizeText(alert.suggestion || alert.message),
    status: currentStatus === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'OPEN',
    dueAt: (existingTask && existingTask.dueAt) || buildDueAt(severity),
    actionLabel: severity === 'HIGH' ? '立即核查' : '安排处理',
    notifyRoles: normalizeArray(alert.notifyRoles),
    latestMetricAt: alert.latestMetricAt || '',
    latestMetricValue: alert.latestMetricValue,
    createdBy: (existingTask && existingTask.createdBy) || alert.createdBy || 'system',
  };
}

async function upsertAlertTask(alert) {
  if (!alert || !alert._id || sanitizeText(alert.status, 'OPEN') === 'CLOSED') {
    return null;
  }

  const taskId = buildAlertTaskId(alert._id);
  const existingTask = await safeGet(COLLECTIONS.tasks, taskId);
  const payload = buildTaskPayload(alert, existingTask);
  return putDoc(COLLECTIONS.tasks, taskId, payload, { merge: true });
}

async function completeAlertTask(alertId, options = {}) {
  if (!alertId) {
    return null;
  }

  const taskId = buildAlertTaskId(alertId);
  const task = await safeGet(COLLECTIONS.tasks, taskId);
  if (!task) {
    return null;
  }

  await updateDoc(COLLECTIONS.tasks, taskId, {
    status: sanitizeText(options.status, 'DONE').toUpperCase(),
    completedAt: new Date().toISOString(),
    latestActionBy: sanitizeText(options.actorOpenid),
    latestActionNote: sanitizeText(options.note, '关联预警已闭环'),
  });

  return safeGet(COLLECTIONS.tasks, taskId);
}

module.exports = {
  buildAlertTaskId,
  upsertAlertTask,
  completeAlertTask,
};
