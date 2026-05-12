const { COLLECTIONS, listDocs, safeGet } = require('../lib/db');
const { ensureFarmScope, ensureRole, ensureTenantReadAccess } = require('../lib/tenant-guard');
const { normalizeArray, pickPagination, sanitizeText, requireFields } = require('../lib/validator');

function pad(value) {
  return String(value).padStart(2, '0');
}

function toDateKey(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function buildDateKeys(dateType = 'week', endDate) {
  const days = dateType === 'month' ? 30 : 7;
  const end = new Date(endDate || new Date());
  const keys = [];
  for (let index = days - 1; index >= 0; index -= 1) {
    const current = new Date(end);
    current.setDate(end.getDate() - index);
    keys.push(toDateKey(current));
  }
  return keys;
}

function formatDateLabel(dateKey) {
  return `${dateKey.slice(5, 7)}/${dateKey.slice(8, 10)}`;
}

function sumBy(items = [], selector) {
  return items.reduce((total, item) => total + (Number(selector(item)) || 0), 0);
}

function normalizeFarmScope(items = [], membership) {
  const scopedFarmIds = normalizeArray(membership && membership.farmIds);
  if (!membership || membership.role === 'OWNER' || !scopedFarmIds.length) {
    return items;
  }
  return items.filter((item) => scopedFarmIds.includes(item._id || item.farmId));
}

function buildMetricTrend(items = [], dateKeys = []) {
  const bucketMap = {};
  dateKeys.forEach((dateKey) => {
    bucketMap[dateKey] = { total: 0, count: 0 };
  });
  items.forEach((item) => {
    const key = item.bucketDate;
    if (!bucketMap[key]) {
      return;
    }
    bucketMap[key].total += Number(item.avgValue) || 0;
    bucketMap[key].count += 1;
  });
  return dateKeys.map((dateKey) => ({
    label: formatDateLabel(dateKey),
    value: bucketMap[dateKey].count ? Number((bucketMap[dateKey].total / bucketMap[dateKey].count).toFixed(1)) : 0,
  }));
}

function buildCountTrend(items = [], dateKeys = [], field = 'createdAt') {
  const counter = {};
  dateKeys.forEach((dateKey) => {
    counter[dateKey] = 0;
  });
  items.forEach((item) => {
    const key = toDateKey(item[field]);
    if (counter[key] !== undefined) {
      counter[key] += 1;
    }
  });
  return dateKeys.map((dateKey) => ({
    label: formatDateLabel(dateKey),
    value: counter[dateKey],
  }));
}

function resolveStatusSummary(tasks = []) {
  const total = tasks.length;
  const done = tasks.filter((item) => ['DONE', 'CLOSED'].includes(item.status)).length;
  const overdue = tasks.filter((item) => item.status !== 'DONE' && item.status !== 'CLOSED' && item.dueAt && new Date(item.dueAt).getTime() < Date.now()).length;
  return {
    total,
    done,
    overdue,
    completionRate: total ? Number((done / total).toFixed(2)) : 0,
  };
}

async function loadScopedFarms(tenantId, membership, farmId) {
  const farms = await listAllDocs(COLLECTIONS.farms, { tenantId, status: 'ACTIVE' }, {
    orderByField: 'updatedAt',
    orderByDirection: 'desc',
    batchSize: 100,
  });
  const scoped = normalizeFarmScope(farms, membership);
  if (!farmId) {
    return scoped;
  }
  return scoped.filter((item) => item._id === farmId);
}

function filterByFarmIds(items = [], farmIds = []) {
  if (!farmIds.length) {
    return items;
  }
  return items.filter((item) => farmIds.includes(item.farmId));
}

function buildMemberIndex(memberships = []) {
  return memberships.reduce((result, item) => {
    const key = item.openid || item.userId || item.customUserId;
    if (key) {
      result[key] = item;
    }
    return result;
  }, {});
}

function sortByNumber(items = [], selector) {
  return [...items].sort((left, right) => (Number(selector(right)) || 0) - (Number(selector(left)) || 0));
}

function buildMetricDefinitionIndex(definitions = []) {
  return (definitions || []).reduce((result, item) => {
    const indicatorCode = sanitizeText(item.indicatorCode);
    if (!indicatorCode) {
      return result;
    }
    const speciesCode = sanitizeText(item.speciesCode);
    const definition = {
      ...item,
      indicatorCode,
      speciesCode,
      threshold: item.threshold || {},
    };
    result[indicatorCode] = result[indicatorCode] || definition;
    if (speciesCode) {
      result[`${speciesCode}__${indicatorCode}`] = definition;
    }
    return result;
  }, {});
}

function resolveMetricDefinition(record = {}, definitionIndex = {}) {
  const speciesCode = sanitizeText(record.speciesCode);
  const indicatorCode = sanitizeText(record.indicatorCode);
  if (!indicatorCode) {
    return null;
  }
  return definitionIndex[`${speciesCode}__${indicatorCode}`] || definitionIndex[indicatorCode] || null;
}

function isMetricException(record = {}, definitionIndex = {}) {
  const definition = resolveMetricDefinition(record, definitionIndex);
  if (!definition) {
    return false;
  }
  const threshold = definition.threshold || {};
  const value = Number(record.value);
  if (!Number.isFinite(value)) {
    return false;
  }
  const min = Number(threshold.min);
  const max = Number(threshold.max);
  const hasMin = Number.isFinite(min);
  const hasMax = Number.isFinite(max);
  if (!hasMin && !hasMax) {
    return false;
  }
  return (hasMin && value < min) || (hasMax && value > max);
}

function resolveMetricSeries(items = [], preferredCode = '') {
  const normalizedCode = sanitizeText(preferredCode);
  const sourceItems = Array.isArray(items) ? items : [];
  if (!sourceItems.length) {
    return {
      indicatorCode: normalizedCode,
      items: [],
    };
  }

  const fallbackCode = sanitizeText(sourceItems[0].indicatorCode);
  const targetCode = normalizedCode || fallbackCode;
  const filteredItems = sourceItems.filter((item) => sanitizeText(item.indicatorCode) === targetCode);

  return {
    indicatorCode: filteredItems.length ? targetCode : fallbackCode,
    items: filteredItems.length ? filteredItems : sourceItems.filter((item) => sanitizeText(item.indicatorCode) === fallbackCode),
  };
}

async function getRoleDashboard({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }

  const farms = await loadScopedFarms(payload.tenantId, membership, payload.farmId);
  const farmIds = farms.map((item) => item._id);
  const dateKeys = buildDateKeys(payload.dateType, payload.endDate);
  const metricWhere = { tenantId: payload.tenantId };
  if (sanitizeText(payload.indicatorCode)) {
    metricWhere.indicatorCode = sanitizeText(payload.indicatorCode);
  }
  const [units, alerts, tasks, snapshots, metricDaily] = await Promise.all([
    listAllDocs(COLLECTIONS.breedingUnits, { tenantId: payload.tenantId, status: 'ACTIVE' }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.alerts, { tenantId: payload.tenantId }, { orderByField: 'createdAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.tasks, { tenantId: payload.tenantId }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.profitSnapshots, { tenantId: payload.tenantId }, { orderByField: 'snapshotDate', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.metricAggDaily, metricWhere, { orderByField: 'bucketDate', orderByDirection: 'desc', batchSize: 100 }),
  ]);

  const scopedUnits = filterByFarmIds(units, farmIds);
  const scopedAlerts = filterByFarmIds(alerts, farmIds);
  const scopedTasks = filterByFarmIds(tasks, farmIds);
  const scopedSnapshots = filterByFarmIds(snapshots, farmIds);
  const scopedMetricDaily = filterByFarmIds(metricDaily, farmIds).filter((item) => dateKeys.includes(item.bucketDate));
  const metricSeries = resolveMetricSeries(scopedMetricDaily, payload.indicatorCode);
  const taskSummary = resolveStatusSummary(scopedTasks);
  const latestSnapshot = scopedSnapshots[0] || null;

  return {
    scope: {
      role: membership.role,
      tenantId: payload.tenantId,
      farmIds,
      farmId: payload.farmId || (farmIds[0] || ''),
      scopeLabel: membership.role === 'OWNER' ? '企业总览' : (membership.role === 'MANAGER' ? '场长视角' : '技术员视角'),
      metricIndicatorCode: metricSeries.indicatorCode,
    },
    metricIndicatorCode: metricSeries.indicatorCode,
    summary: {
      farmCount: farms.length,
      unitCount: scopedUnits.length,
      openAlertCount: scopedAlerts.filter((item) => item.status === 'OPEN').length,
      taskCompletionRate: taskSummary.completionRate,
      overdueTaskCount: taskSummary.overdue,
      profitEstimate: latestSnapshot ? Number(latestSnapshot.estimatedProfit) || 0 : 0,
    },
    charts: {
      metricTrend: buildMetricTrend(metricSeries.items, dateKeys),
      alertTrend: buildCountTrend(scopedAlerts, dateKeys),
    },
    latestSnapshot,
  };
}

async function getFarmReport({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmId']);
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);
  const dateKeys = buildDateKeys(payload.dateType, payload.endDate);
  const metricWhere = { tenantId: payload.tenantId, farmId: payload.farmId };
  if (sanitizeText(payload.indicatorCode)) {
    metricWhere.indicatorCode = sanitizeText(payload.indicatorCode);
  }
  const [farm, units, alerts, tasks, memberships, metricDaily, metricRecords, latestProfit] = await Promise.all([
    safeGet(COLLECTIONS.farms, payload.farmId),
    listAllDocs(COLLECTIONS.breedingUnits, { tenantId: payload.tenantId, farmId: payload.farmId, status: 'ACTIVE' }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.alerts, { tenantId: payload.tenantId, farmId: payload.farmId }, { orderByField: 'createdAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.tasks, { tenantId: payload.tenantId, farmId: payload.farmId }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.tenantMemberships, { tenantId: payload.tenantId, status: 'ACTIVE' }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.metricAggDaily, metricWhere, { orderByField: 'bucketDate', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.metricRecords, { tenantId: payload.tenantId, farmId: payload.farmId }, { orderByField: 'ts', orderByDirection: 'desc', batchSize: 100 }),
    listDocs(COLLECTIONS.profitSnapshots, { tenantId: payload.tenantId, farmId: payload.farmId }, { orderByField: 'snapshotDate', orderByDirection: 'desc', limit: 1 }),
  ]);
  const memberIndex = buildMemberIndex(memberships);
  const visibleMembers = memberships.filter((item) => item.role === 'TECHNICIAN' || item.role === 'MANAGER');
  const metricSeries = resolveMetricSeries(metricDaily.filter((item) => dateKeys.includes(item.bucketDate)), payload.indicatorCode);
  const subordinateStats = visibleMembers.map((member) => {
    const identityKey = member.openid || member.userId || member.customUserId;
    const ownedMetrics = metricRecords.filter((item) => item.createdBy && item.createdBy === identityKey);
    const ownedTasks = tasks.filter((item) => item.assigneeOpenid === identityKey || item.role === member.role);
    return {
      memberId: member._id,
      displayName: member.displayName || member.openid || '未命名成员',
      role: member.role,
      roleLabel: member.role === 'MANAGER' ? '场长' : '技术员',
      metricCount: ownedMetrics.length,
      alertCount: alerts.filter((item) => item.createdBy === identityKey && item.status === 'OPEN').length,
      taskDoneCount: ownedTasks.filter((item) => ['DONE', 'CLOSED'].includes(item.status)).length,
      taskTotal: ownedTasks.length,
      lastActiveAt: (ownedMetrics[0] && ownedMetrics[0].ts) || (ownedTasks[0] && (ownedTasks[0].updatedAt || ownedTasks[0].createdAt)) || '',
    };
  }).filter((item) => item.metricCount || item.taskTotal || item.role === 'MANAGER');
  const taskSummary = resolveStatusSummary(tasks);
  const openAlerts = alerts.filter((item) => item.status === 'OPEN');

  return {
    farm,
    metricIndicatorCode: metricSeries.indicatorCode,
    summary: {
      unitCount: units.length,
      quantityTotal: sumBy(units, (item) => item.quantity),
      openAlertCount: openAlerts.length,
      highAlertCount: openAlerts.filter((item) => item.severity === 'HIGH').length,
      taskCompletionRate: taskSummary.completionRate,
      latestProfit: latestProfit[0] ? Number(latestProfit[0].estimatedProfit) || 0 : 0,
    },
    metricTrend: buildMetricTrend(metricSeries.items, dateKeys),
    alertSummary: {
      openCount: openAlerts.length,
      closedCount: alerts.filter((item) => item.status === 'CLOSED').length,
      topSeverity: openAlerts[0] ? sanitizeText(openAlerts[0].severity, 'MEDIUM') : 'LOW',
    },
    taskSummary,
    subordinateStats: sortByNumber(subordinateStats, (item) => item.metricCount + item.taskTotal),
    latestAlerts: openAlerts.slice(0, 5).map((item) => ({
      ...item,
      ownerName: (memberIndex[item.createdBy] && memberIndex[item.createdBy].displayName) || item.createdBy || '系统',
    })),
  };
}

async function getTenantReport({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureRole(session, 'OWNER', payload.tenantId);
  const dateKeys = buildDateKeys(payload.dateType, payload.endDate);
  const metricWhere = { tenantId: payload.tenantId };
  if (sanitizeText(payload.indicatorCode)) {
    metricWhere.indicatorCode = sanitizeText(payload.indicatorCode);
  }
  const [farms, alerts, tasks, snapshots, memberships, metricDaily] = await Promise.all([
    loadScopedFarms(payload.tenantId, membership),
    listAllDocs(COLLECTIONS.alerts, { tenantId: payload.tenantId }, { orderByField: 'createdAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.tasks, { tenantId: payload.tenantId }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.profitSnapshots, { tenantId: payload.tenantId }, { orderByField: 'snapshotDate', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.tenantMemberships, { tenantId: payload.tenantId, status: 'ACTIVE' }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.metricAggDaily, metricWhere, { orderByField: 'bucketDate', orderByDirection: 'desc', batchSize: 100 }),
  ]);

  const metricSeries = resolveMetricSeries(metricDaily.filter((item) => dateKeys.includes(item.bucketDate)), payload.indicatorCode);
  const farmRanking = farms.map((farm) => {
    const farmAlerts = alerts.filter((item) => item.farmId === farm._id && item.status === 'OPEN');
    const farmSnapshots = snapshots.filter((item) => item.farmId === farm._id);
    const latestSnapshot = farmSnapshots[0] || null;
    return {
      farmId: farm._id,
      farmName: farm.farmName || '未命名场区',
      openAlertCount: farmAlerts.length,
      highAlertCount: farmAlerts.filter((item) => item.severity === 'HIGH').length,
      latestProfit: latestSnapshot ? Number(latestSnapshot.estimatedProfit) || 0 : 0,
      latestSnapshotDate: latestSnapshot ? latestSnapshot.snapshotDate : '',
    };
  });

  const managerPerformance = memberships
    .filter((item) => item.role === 'MANAGER')
    .map((item) => {
      const farmIds = normalizeArray(item.farmIds);
      const managerTasks = tasks.filter((task) => task.assigneeOpenid === item.openid || (farmIds.length && farmIds.includes(task.farmId)));
      const doneCount = managerTasks.filter((task) => ['DONE', 'CLOSED'].includes(task.status)).length;
      return {
        memberId: item._id,
        displayName: item.displayName || item.openid || '未命名场长',
        farmCount: farmIds.length,
        taskTotal: managerTasks.length,
        doneCount,
        completionRate: managerTasks.length ? Number((doneCount / managerTasks.length).toFixed(2)) : 0,
      };
    });

  return {
    tenantId: payload.tenantId,
    metricIndicatorCode: metricSeries.indicatorCode,
    summary: {
      farmCount: farms.length,
      memberCount: memberships.length,
      openAlertCount: alerts.filter((item) => item.status === 'OPEN').length,
      profitTotal: sumBy(farmRanking, (item) => item.latestProfit),
    },
    farmRanking: sortByNumber(farmRanking, (item) => item.latestProfit - item.openAlertCount * 100).slice(0, 10),
    profitTrend: buildCountTrend(snapshots, dateKeys, 'snapshotDate').map((item) => ({
      label: item.label,
      value: Number(sumBy(snapshots.filter((snapshot) => toDateKey(snapshot.snapshotDate) === dateKeys.find((key) => formatDateLabel(key) === item.label)), (snapshot) => snapshot.estimatedProfit).toFixed(2)),
    })),
    alertDistribution: [
      { label: '高风险', value: alerts.filter((item) => item.status === 'OPEN' && item.severity === 'HIGH').length },
      { label: '中风险', value: alerts.filter((item) => item.status === 'OPEN' && item.severity === 'MEDIUM').length },
      { label: '低风险', value: alerts.filter((item) => item.status === 'OPEN' && item.severity === 'LOW').length },
    ],
    managerPerformance: sortByNumber(managerPerformance, (item) => item.completionRate),
    metricTrend: buildMetricTrend(metricSeries.items, dateKeys),
  };
}

async function listSubordinateMetrics({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }
  const [records, memberships, indicatorDefinitions] = await Promise.all([
    listAllDocs(COLLECTIONS.metricRecords, payload.farmId ? { tenantId: payload.tenantId, farmId: payload.farmId } : { tenantId: payload.tenantId }, {
      orderByField: 'ts',
      orderByDirection: 'desc',
      batchSize: 100,
    }),
    listAllDocs(COLLECTIONS.tenantMemberships, { tenantId: payload.tenantId, status: 'ACTIVE' }, {
      orderByField: 'updatedAt',
      orderByDirection: 'desc',
      batchSize: 100,
    }),
    listAllDocs(COLLECTIONS.indicatorDefinitions, { tenantId: payload.tenantId }, {
      orderByField: 'updatedAt',
      orderByDirection: 'desc',
      batchSize: 100,
    }),
  ]);
  const memberIndex = buildMemberIndex(memberships);
  const definitionIndex = buildMetricDefinitionIndex(indicatorDefinitions);
  const bucket = {};
  records.forEach((item) => {
    if (payload.indicatorCode && item.indicatorCode !== payload.indicatorCode) {
      return;
    }
    const operatorId = item.createdBy || 'system';
    if (!bucket[operatorId]) {
      const member = memberIndex[operatorId] || {};
      bucket[operatorId] = {
        operatorOpenid: operatorId,
        operatorName: member.displayName || operatorId,
        recordCount: 0,
        exceptionCount: 0,
        latestAt: item.ts,
      };
    }
    bucket[operatorId].recordCount += 1;
    if (isMetricException(item, definitionIndex)) {
      bucket[operatorId].exceptionCount += 1;
    }
  });
  const items = sortByNumber(Object.values(bucket), (item) => item.recordCount);
  const pagination = pickPagination(payload);
  return {
    items: items.slice(pagination.skip, pagination.skip + pagination.limit),
    total: items.length,
  };
}

async function listSubordinateTasks({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }
  const where = { tenantId: payload.tenantId };
  if (payload.farmId) {
    where.farmId = payload.farmId;
  }
  const items = await listAllDocs(COLLECTIONS.tasks, where, {
    orderByField: 'dueAt',
    orderByDirection: 'asc',
    batchSize: 100,
  });
  const filtered = payload.status ? items.filter((item) => item.status === payload.status) : items;
  const pagination = pickPagination(payload);
  return {
    items: filtered.slice(pagination.skip, pagination.skip + pagination.limit),
    total: filtered.length,
  };
}

async function listReportSnapshots({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }
  const where = { tenantId: payload.tenantId };
  if (payload.farmId) {
    where.farmId = payload.farmId;
  }
  if (payload.snapshotType) {
    where.snapshotType = payload.snapshotType;
  }
  const items = await listDocs(COLLECTIONS.reportSnapshots, where, {
    ...pickPagination(payload),
    orderByField: 'dateKey',
    orderByDirection: 'desc',
  });
  return { items };
}

module.exports = {
  getRoleDashboard,
  getFarmReport,
  getTenantReport,
  listSubordinateMetrics,
  listSubordinateTasks,
  listReportSnapshots,
};
