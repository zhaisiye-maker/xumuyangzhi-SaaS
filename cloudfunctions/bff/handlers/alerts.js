const { COLLECTIONS, addDoc, countDocs, listAllDocs, listDocs, safeGet, updateDoc } = require('../lib/db');
const { completeAlertTask, upsertAlertTask } = require('../lib/task-center');
const { ensureFarmScope, ensureRole, ensureTenantReadAccess, ensureUnitScope } = require('../lib/tenant-guard');
const { normalizeArray, pickPagination, pickSort, requireFields, sanitizeText } = require('../lib/validator');

const ALERT_SOURCE_MANUAL = 'manual';
const ALERT_SOURCE_RULE = 'rule';

function filterByUnitScope(items = [], membership = {}) {
  const scopedUnitIds = Array.isArray(membership.unitIds) ? membership.unitIds.filter(Boolean) : [];
  if (membership.role === 'OWNER' || !scopedUnitIds.length) {
    return items;
  }
  return items.filter((item) => scopedUnitIds.includes(item.unitId));
}

function buildAlertWhere(payload = {}) {
  const where = { tenantId: payload.tenantId };
  ['status', 'severity', 'farmId', 'unitId', 'speciesCode', 'source', 'ruleId'].forEach((field) => {
    if (payload[field]) {
      where[field] = payload[field];
    }
  });
  return where;
}

function buildAlertSummary(items = []) {
  const openItems = items.filter((item) => item.status === 'OPEN');
  return {
    openCount: openItems.length,
    highCount: openItems.filter((item) => item.severity === 'HIGH').length,
    closedCount: items.filter((item) => item.status === 'CLOSED').length,
    manualCount: openItems.filter((item) => item.source === ALERT_SOURCE_MANUAL).length,
    ruleCount: openItems.filter((item) => item.source === ALERT_SOURCE_RULE).length,
  };
}

async function listAlerts({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureRole(session, 'TECHNICIAN', payload.tenantId);
  const where = buildAlertWhere(payload);
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }
  if (payload.unitId) {
    ensureUnitScope(membership, payload.unitId);
  }

  const items = await listDocs(COLLECTIONS.alerts, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'createdAt', 'desc'),
  });
  return { items: filterByUnitScope(items, membership) };
}

async function createAlert({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmId', 'unitId', 'title']);
  const membership = ensureRole(session, 'TECHNICIAN', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);
  ensureUnitScope(membership, payload.unitId);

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
    source: sanitizeText(payload.source, ALERT_SOURCE_MANUAL),
    metricSource: sanitizeText(payload.metricSource),
    indicatorCode: sanitizeText(payload.indicatorCode),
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
  ensureUnitScope(membership, alert.unitId);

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

  const baseWhere = buildAlertWhere(payload);
  delete baseWhere.status;
  delete baseWhere.severity;

  const scopedUnitIds = Array.isArray(membership.unitIds) ? membership.unitIds.filter(Boolean) : [];
  if (membership.role !== 'OWNER' && scopedUnitIds.length) {
    const items = filterByUnitScope(await listAllDocs(COLLECTIONS.alerts, baseWhere, {
      orderByField: 'updatedAt',
      orderByDirection: 'desc',
      batchSize: 100,
    }), membership);
    return {
      summary: buildAlertSummary(items),
    };
  }

  const [openCount, highCount, closedCount, manualCount, ruleCount] = await Promise.all([
    countDocs(COLLECTIONS.alerts, { ...baseWhere, status: 'OPEN' }),
    countDocs(COLLECTIONS.alerts, { ...baseWhere, severity: 'HIGH', status: 'OPEN' }),
    countDocs(COLLECTIONS.alerts, { ...baseWhere, status: 'CLOSED' }),
    countDocs(COLLECTIONS.alerts, { ...baseWhere, source: ALERT_SOURCE_MANUAL, status: 'OPEN' }),
    countDocs(COLLECTIONS.alerts, { ...baseWhere, source: ALERT_SOURCE_RULE, status: 'OPEN' }),
  ]);

  return {
    summary: {
      openCount,
      highCount,
      closedCount,
      manualCount,
      ruleCount,
    },
  };
}

module.exports = {
  listAlerts,
  createAlert,
  updateAlertStatus,
  getAlertSummary,
};
