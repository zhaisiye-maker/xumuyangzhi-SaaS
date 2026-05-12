const { createJobResult } = require('../lib/job-runner');
const { nowIso } = require('../lib/notification');
const { listAllDocs } = require('../lib/query');

function sumBy(items = [], selector) {
  return items.reduce((total, item) => total + (Number(selector(item)) || 0), 0);
}

function toDateKey(value) {
  return new Date(value || Date.now()).toISOString().slice(0, 10);
}

module.exports = async function buildReportSnapshots(db, event = {}) {
  const dateKey = toDateKey(event.dateKey || Date.now());
  const [tenants, farms, units, alerts, tasks, profits] = await Promise.all([
    listAllDocs(db, 'tenants', { status: 'ACTIVE' }, { batchSize: 100 }),
    listAllDocs(db, 'farms', { status: 'ACTIVE' }, { batchSize: 100 }),
    listAllDocs(db, 'breeding_units', { status: 'ACTIVE' }, { batchSize: 100 }),
    listAllDocs(db, 'alerts', {}, { batchSize: 100 }),
    listAllDocs(db, 'tasks', {}, { batchSize: 100 }),
    listAllDocs(db, 'profit_snapshots', {}, { orderByField: 'snapshotDate', orderByDirection: 'desc', batchSize: 100 }),
  ]);

  const docs = [];
  tenants.forEach((tenant) => {
    const tenantFarms = farms.filter((item) => item.tenantId === tenant._id);
    const tenantAlerts = alerts.filter((item) => item.tenantId === tenant._id && item.status === 'OPEN');
    const tenantTasks = tasks.filter((item) => item.tenantId === tenant._id);
    const tenantProfit = profits.filter((item) => item.tenantId === tenant._id);
    docs.push({
      _id: `report__${tenant._id}__tenant__${dateKey}`,
      tenantId: tenant._id,
      farmId: '',
      snapshotType: 'DAILY',
      scopeType: 'TENANT',
      dateKey,
      summary: {
        farmCount: tenantFarms.length,
        unitCount: units.filter((item) => item.tenantId === tenant._id).length,
        openAlertCount: tenantAlerts.length,
        taskCompletionRate: tenantTasks.length ? Number((tenantTasks.filter((item) => ['DONE', 'CLOSED'].includes(item.status)).length / tenantTasks.length).toFixed(2)) : 0,
        latestProfit: tenantProfit[0] ? Number(tenantProfit[0].estimatedProfit) || 0 : 0,
      },
      generatedAt: nowIso(),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
    tenantFarms.forEach((farm) => {
      const farmAlerts = tenantAlerts.filter((item) => item.farmId === farm._id);
      const farmTasks = tenantTasks.filter((item) => item.farmId === farm._id);
      const farmUnits = units.filter((item) => item.farmId === farm._id);
      const farmProfit = tenantProfit.filter((item) => item.farmId === farm._id);
      docs.push({
        _id: `report__${tenant._id}__${farm._id}__${dateKey}`,
        tenantId: tenant._id,
        farmId: farm._id,
        snapshotType: 'DAILY',
        scopeType: 'FARM',
        dateKey,
        summary: {
          farmName: farm.farmName || '',
          unitCount: farmUnits.length,
          quantityTotal: sumBy(farmUnits, (item) => item.quantity),
          openAlertCount: farmAlerts.length,
          taskCompletionRate: farmTasks.length ? Number((farmTasks.filter((item) => ['DONE', 'CLOSED'].includes(item.status)).length / farmTasks.length).toFixed(2)) : 0,
          latestProfit: farmProfit[0] ? Number(farmProfit[0].estimatedProfit) || 0 : 0,
        },
        generatedAt: nowIso(),
        createdAt: nowIso(),
        updatedAt: nowIso(),
      });
    });
  });

  await Promise.all(docs.map((item) => db.collection('report_snapshots').doc(item._id).set({ data: item })));

  const sourceCounts = {
    tenants: tenants.length,
    farms: farms.length,
    units: units.length,
    alerts: alerts.length,
    tasks: tasks.length,
    profits: profits.length,
  };

  return createJobResult({
    stats: {
      scannedCount: Object.values(sourceCounts).reduce((total, value) => total + value, 0),
      processedCount: docs.length,
      successCount: docs.length,
      failureCount: 0,
      skippedCount: 0,
    },
    steps: [
      {
        name: 'load-report-sources',
        scannedCount: Object.values(sourceCounts).reduce((total, value) => total + value, 0),
        processedCount: Object.values(sourceCounts).reduce((total, value) => total + value, 0),
        successCount: Object.values(sourceCounts).reduce((total, value) => total + value, 0),
        note: `dateKey=${dateKey}`,
      },
      {
        name: 'compose-report-snapshots',
        scannedCount: tenants.length,
        processedCount: docs.length,
        successCount: docs.length,
        note: '按租户与场区生成日报快照文档。',
      },
      {
        name: 'write-report-snapshots',
        scannedCount: docs.length,
        processedCount: docs.length,
        successCount: docs.length,
        note: '回写 report_snapshots 集合。',
      },
    ],
    metadata: {
      dateKey,
      sourceCounts,
      snapshotCount: docs.length,
    },
  });
};
