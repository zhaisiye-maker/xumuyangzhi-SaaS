const { COLLECTIONS, addDoc, countDocs, listAllDocs, listDocs, safeGet, updateDoc } = require('../lib/db');
const { completeAlertTask, upsertAlertTask } = require('../lib/task-center');
const { ensureFarmScope, ensureRole, ensureTenantReadAccess, ensureUnitScope } = require('../lib/tenant-guard');
const { assert, normalizeDate, pickPagination, pickSort, requireFields, sanitizeText } = require('../lib/validator');


function compareThreshold(value, condition = {}) {
  const numericValue = Number(value);
  const operator = String(condition.operator || 'GT').trim().toUpperCase();
  const thresholdValue = Number(condition.thresholdValue);

  if (!Number.isFinite(numericValue) || !Number.isFinite(thresholdValue)) {
    return false;
  }

  switch (operator) {
    case 'GT':
      return numericValue > thresholdValue;
    case 'GTE':
      return numericValue >= thresholdValue;
    case 'LT':
      return numericValue < thresholdValue;
    case 'LTE':
      return numericValue <= thresholdValue;
    case 'EQ':
      return numericValue === thresholdValue;
    default:
      return false;
  }
}

function buildAlertMessage(rule, payload) {
  const operatorLabelMap = {
    GT: '>',
    GTE: '>=',
    LT: '<',
    LTE: '<=',
    EQ: '=',
  };
  const condition = rule.condition || {};
  const operator = String(condition.operator || 'GT').trim().toUpperCase();
  const operatorLabel = operatorLabelMap[operator] || operator;
  const thresholdValue = condition.thresholdValue;
  return `${rule.ruleName}：${payload.indicatorCode}=${payload.value}，阈值 ${operatorLabel} ${thresholdValue}`;
}

function filterByUnitScope(items = [], membership = {}, idField = 'unitId') {
  const scopedUnitIds = Array.isArray(membership.unitIds) ? membership.unitIds.filter(Boolean) : [];
  if (membership.role === 'OWNER' || !scopedUnitIds.length) {
    return items;
  }
  return items.filter((item) => scopedUnitIds.includes(item[idField] || item._id));
}


async function syncAlertByRule({ session, payload, rule }) {
  const existingAlerts = await listDocs(COLLECTIONS.alerts, {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    unitId: payload.unitId,
    ruleId: rule._id,
    status: 'OPEN',
  }, {
    orderByField: 'updatedAt',
    orderByDirection: 'desc',
    limit: 5,
  });

  const matched = compareThreshold(payload.value, rule.condition);

  if (!matched) {
    if (existingAlerts[0]) {
      await updateDoc(COLLECTIONS.alerts, existingAlerts[0]._id, {
        status: 'CLOSED',
        latestActionBy: session.openid,
        latestActionNote: '指标恢复至阈值范围，自动闭环',
        closedAt: new Date().toISOString(),
      });
      await completeAlertTask(existingAlerts[0]._id, {
        actorOpenid: session.openid,
        note: '指标恢复至阈值范围，自动闭环',
      });
    }
    return null;
  }

  const nextMessage = buildAlertMessage(rule, payload);
  if (existingAlerts[0]) {
    await updateDoc(COLLECTIONS.alerts, existingAlerts[0]._id, {
      title: rule.ruleName,
      message: nextMessage,
      severity: sanitizeText(rule.severity, 'MEDIUM'),
      suggestion: sanitizeText(rule.suggestion),
      notifyRoles: rule.notifyRoles || ['OWNER', 'MANAGER', 'TECHNICIAN'],
      source: sanitizeText(payload.source, 'manual'),
      latestMetricValue: Number(payload.value),
      latestMetricAt: normalizeDate(payload.ts, new Date().toISOString()),
    });
    const nextAlert = await safeGet(COLLECTIONS.alerts, existingAlerts[0]._id);
    await upsertAlertTask(nextAlert);
    return nextAlert;
  }

  const nextAlert = await addDoc(COLLECTIONS.alerts, {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    unitId: payload.unitId,
    speciesCode: sanitizeText(payload.speciesCode),
    ruleId: rule._id,
    title: rule.ruleName,
    message: nextMessage,
    severity: sanitizeText(rule.severity, 'MEDIUM'),
    status: 'OPEN',
    suggestion: sanitizeText(rule.suggestion),
    notifyRoles: rule.notifyRoles || ['OWNER', 'MANAGER', 'TECHNICIAN'],
    source: 'rule',
    metricSource: sanitizeText(payload.source, 'manual'),
    indicatorCode: sanitizeText(payload.indicatorCode),
    latestMetricValue: Number(payload.value),
    latestMetricAt: normalizeDate(payload.ts, new Date().toISOString()),
    createdBy: session.openid,

  });
  await upsertAlertTask(nextAlert);
  return nextAlert;
}

async function evaluateAlertRules({ session, payload }) {
  const rules = await listAllDocs(COLLECTIONS.alertRules, {
    tenantId: payload.tenantId,
    speciesCode: payload.speciesCode,
    enabled: true,
  }, {
    orderByField: 'updatedAt',
    orderByDirection: 'desc',
    batchSize: 100,
  });

  const matchedRules = rules.filter((rule) => {
    const condition = rule.condition || {};
    const indicatorCode = sanitizeText(condition.indicatorCode);
    const allowFarm = !rule.farmId || rule.farmId === payload.farmId;
    return allowFarm && indicatorCode === payload.indicatorCode;
  });

  const results = [];
  for (const rule of matchedRules) {
    const alert = await syncAlertByRule({ session, payload, rule });
    if (alert) {
      results.push(alert);
    }
  }

  return results;
}

async function writeMetricRecord({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmId', 'unitId', 'speciesCode', 'indicatorCode', 'value']);
  const membership = ensureRole(session, 'TECHNICIAN', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);
  ensureUnitScope(membership, payload.unitId);

  const unit = await safeGet(COLLECTIONS.breedingUnits, payload.unitId);
  assert(unit, 'NOT_FOUND', '养殖单元不存在');
  assert(unit.tenantId === payload.tenantId && unit.farmId === payload.farmId, 'BAD_REQUEST', '养殖单元与当前场区不匹配');

  const record = await addDoc(COLLECTIONS.metricRecords, {

    tenantId: payload.tenantId,
    farmId: payload.farmId,
    unitId: payload.unitId,
    speciesCode: sanitizeText(payload.speciesCode),
    indicatorCode: sanitizeText(payload.indicatorCode),
    stageCode: sanitizeText(payload.stageCode || (unit && unit.stageCode)),
    value: Number(payload.value),
    source: sanitizeText(payload.source, 'manual'),
    note: sanitizeText(payload.note),
    ts: normalizeDate(payload.ts, new Date().toISOString()),
    createdBy: session.openid,
  });

  const triggeredAlerts = await evaluateAlertRules({
    session,
    payload: {
      ...payload,
      value: Number(payload.value),
      ts: record.ts,
      speciesCode: sanitizeText(payload.speciesCode),
      indicatorCode: sanitizeText(payload.indicatorCode),
    },
  });

  return { record, triggeredAlerts };
}

async function listMetricRecords({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  const where = { tenantId: payload.tenantId };

  ['farmId', 'unitId', 'speciesCode', 'indicatorCode', 'source'].forEach((field) => {
    if (payload[field]) {
      where[field] = payload[field];
    }
  });

  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }
  if (payload.unitId) {
    ensureUnitScope(membership, payload.unitId);
  }

  const items = await listDocs(COLLECTIONS.metricRecords, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'ts', 'desc'),
  });

  return { items: filterByUnitScope(items, membership) };
}


async function getMonitorOverview({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  const farmId = payload.farmId || '';
  if (farmId) {
    ensureFarmScope(membership, farmId);
  }

  const unitWhere = { tenantId: payload.tenantId, status: 'ACTIVE' };
  if (farmId) {
    unitWhere.farmId = farmId;
  }

  const unitItems = await listAllDocs(COLLECTIONS.breedingUnits, unitWhere, {
    orderByField: 'updatedAt',
    orderByDirection: 'desc',
    batchSize: 100,
  });
  const units = filterByUnitScope(unitItems, membership, '_id');

  const alertsWhere = { tenantId: payload.tenantId, status: 'OPEN' };
  if (farmId) {
    alertsWhere.farmId = farmId;
  }

  const alertItems = await listAllDocs(COLLECTIONS.alerts, alertsWhere, {
    orderByField: 'updatedAt',
    orderByDirection: 'desc',
    batchSize: 100,
  });
  const latestMetricItems = await listAllDocs(COLLECTIONS.metricRecords, farmId ? { tenantId: payload.tenantId, farmId } : { tenantId: payload.tenantId }, {
    orderByField: 'ts',
    orderByDirection: 'desc',
    batchSize: 100,
  });
  const latestMetrics = filterByUnitScope(latestMetricItems, membership).slice(0, 20);
  const openAlertCount = filterByUnitScope(alertItems, membership).length;

  const quantityTotal = units.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const activeUnitCount = units.length;

  return {
    summary: {
      activeUnitCount,
      quantityTotal,
      openAlertCount,
    },
    latestMetrics,
    units,
  };
}


module.exports = {
  writeMetricRecord,
  listMetricRecords,
  getMonitorOverview,
};
