const { nowIso } = require('../lib/notification');

function sumBy(items = [], selector) {
  return items.reduce((total, item) => total + (Number(selector(item)) || 0), 0);
}

function toDateKey(value) {
  return new Date(value || Date.now()).toISOString().slice(0, 10);
}

module.exports = async function buildReportSnapshots(db, event = {}) {
  const dateKey = toDateKey(event.dateKey || Date.now());
  const [tenantsResult, farmsResult, unitsResult, alertsResult, tasksResult, profitsResult] = await Promise.all([
    db.collection('tenants').where({ status: 'ACTIVE' }).limit(100).get(),
    db.collection('farms').where({ status: 'ACTIVE' }).limit(200).get(),
    db.collection('breeding_units').where({ status: 'ACTIVE' }).limit(500).get(),
    db.collection('alerts').limit(500).get(),
    db.collection('tasks').limit(500).get(),
    db.collection('profit_snapshots').orderBy('snapshotDate', 'desc').limit(200).get(),
  ]);

  const tenants = tenantsResult.data || [];
  const farms = farmsResult.data || [];
  const units = unitsResult.data || [];
  const alerts = alertsResult.data || [];
  const tasks = tasksResult.data || [];
  const profits = profitsResult.data || [];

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
  return {
    dateKey,
    snapshotCount: docs.length,
  };
};
