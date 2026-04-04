const { COLLECTIONS, addDoc, countDocs, listDocs, safeGet, updateDoc } = require('../lib/db');
const { completeAlertTask, upsertAlertTask } = require('../lib/task-center');
const { ensureFarmScope, ensureRole, ensureTenantReadAccess } = require('../lib/tenant-guard');
const { normalizeArray, pickPagination, pickSort, requireFields, sanitizeText } = require('../lib/validator');


async function listAlerts({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureRole(session, 'TECHNICIAN', payload.tenantId);
  const where = { tenantId: payload.tenantId };
  ['status', 'severity', 'farmId', 'unitId', 'speciesCode'].forEach((field) => {
    if (payload[field]) {
      where[field] = payload[field];
    }
  });
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }

  const items = await listDocs(COLLECTIONS.alerts, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'createdAt', 'desc'),
  });
  return { items };
}

async function createAlert({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmId', 'unitId', 'title']);
  const membership = ensureRole(session, 'TECHNICIAN', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);

  const alert = await addDoc(COLLECTIONS.alerts, {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    unitId: payload.unitId,
    speciesCode: sanitizeText(payload.speciesCode),
    ruleId: payload.ruleId || '',
    title: sanitizeText(payload.title),
    message: sanitizeText(payload.message),
    severity: sanitizeText(payload.severity, 'MEDIUM'),
    status: sanitizeText(payload.status, 'OPEN'),
    suggestion: sanitizeText(payload.suggestion),
    notifyRoles: normalizeArray(payload.notifyRoles),
    source: sanitizeText(payload.source, 'manual'),
    createdBy: session.openid,
  });

  const task = await upsertAlertTask(alert);
  return { alert, task };
}

async function updateAlertStatus({ session, payload }) {
  requireFields(payload, ['alertId', 'status']);
  const alert = await safeGet(COLLECTIONS.alerts, payload.alertId);
  const membership = ensureRole(session, 'TECHNICIAN', alert.tenantId);
  ensureFarmScope(membership, alert.farmId);

  const nextStatus = sanitizeText(payload.status).toUpperCase();
  const patch = {
    status: nextStatus,
    latestActionBy: session.openid,
    latestActionNote: sanitizeText(payload.note),
  };

  if (nextStatus === 'CLOSED') {
    patch.closedAt = new Date().toISOString();
  }

  await updateDoc(COLLECTIONS.alerts, payload.alertId, patch);
  const nextAlert = await safeGet(COLLECTIONS.alerts, payload.alertId);

  if (nextStatus === 'CLOSED') {
    await completeAlertTask(payload.alertId, {
      actorOpenid: session.openid,
      note: sanitizeText(payload.note, '预警已闭环，关联任务同步完成'),
    });
  } else {
    await upsertAlertTask(nextAlert);
  }

  return { alert: nextAlert };
}

async function getAlertSummary({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }


  const baseWhere = { tenantId: payload.tenantId };
  if (payload.farmId) {
    baseWhere.farmId = payload.farmId;
  }

  const [openCount, highCount, closedCount] = await Promise.all([
    countDocs(COLLECTIONS.alerts, { ...baseWhere, status: 'OPEN' }),
    countDocs(COLLECTIONS.alerts, { ...baseWhere, severity: 'HIGH', status: 'OPEN' }),
    countDocs(COLLECTIONS.alerts, { ...baseWhere, status: 'CLOSED' }),
  ]);

  return {
    summary: {
      openCount,
      highCount,
      closedCount,
    },
  };
}

module.exports = {
  listAlerts,
  createAlert,
  updateAlertStatus,
  getAlertSummary,
};
