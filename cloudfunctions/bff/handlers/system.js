const { COLLECTIONS, listDocs } = require('../lib/db');
const { ensureTenantReadAccess } = require('../lib/tenant-guard');
const { assert, sanitizeText } = require('../lib/validator');

const JOB_CATALOG = [
  { jobName: 'weatherSync', label: '天气快照同步' },
  { jobName: 'marketSync', label: '行情同步与兜底' },
  { jobName: 'aggregateMetrics', label: '指标聚合' },
  { jobName: 'buildReportSnapshots', label: '日报快照构建' },
  { jobName: 'pushDailyReport', label: '日报推送' },
  { jobName: 'pushRoleNotifications', label: '角色通知推送' },
];

function isCollectionMissing(error) {
  const message = `${(error && (error.errMsg || error.message)) || ''}`;
  return /collection.*not exists|collection.*does not exist|集合.*不存在|database collection not exists/i.test(message);
}

async function listDocsOrEmpty(collectionName, where = {}, options = {}) {
  try {
    return await listDocs(collectionName, where, options);
  } catch (error) {
    if (isCollectionMissing(error)) {
      return [];
    }
    throw error;
  }
}

function normalizeDate(value) {
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date;
}

function diffMinutes(value) {
  const date = normalizeDate(value);
  if (!date) {
    return null;
  }
  return Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));
}

function probeStatus(value, healthyMinutes, warningMinutes) {
  const ageMinutes = diffMinutes(value);
  if (!Number.isFinite(ageMinutes)) {
    return { status: 'MISSING', ageMinutes: null };
  }
  if (ageMinutes <= healthyMinutes) {
    return { status: 'HEALTHY', ageMinutes };
  }
  if (ageMinutes <= warningMinutes) {
    return { status: 'WARNING', ageMinutes };
  }
  return { status: 'STALE', ageMinutes };
}

function formatAgeText(ageMinutes) {
  if (!Number.isFinite(ageMinutes)) {
    return '暂无记录';
  }
  if (ageMinutes < 60) {
    return `${ageMinutes} 分钟前`;
  }
  const hours = Math.floor(ageMinutes / 60);
  const minutes = ageMinutes % 60;
  if (!minutes) {
    return `${hours} 小时前`;
  }
  return `${hours} 小时 ${minutes} 分钟前`;
}

function buildSchedulerJobView(job, item) {
  if (!item) {
    return {
      jobName: job.jobName,
      label: job.label,
      status: 'MISSING',
      success: false,
      finishedAt: '',
      durationMs: 0,
      runId: '',
      warningCount: 0,
      stats: null,
      detail: '还没有最近一次执行摘要。',
      errorMessage: '',
    };
  }

  const resultStats = item.result && item.result.stats ? item.result.stats : null;
  const warningCount = item.result && Array.isArray(item.result.warnings) ? item.result.warnings.length : 0;
  const errorMessage = item.error ? sanitizeText(item.error.message) : '';
  return {
    jobName: job.jobName,
    label: job.label,
    status: item.success ? 'SUCCESS' : 'FAILED',
    success: !!item.success,
    finishedAt: item.finishedAt || '',
    durationMs: Number(item.durationMs) || 0,
    runId: item.runId || '',
    warningCount,
    stats: resultStats,
    detail: item.success
      ? `最近执行 ${formatAgeText(diffMinutes(item.finishedAt))}；成功 ${resultStats ? resultStats.successCount || 0 : 0}，失败 ${resultStats ? resultStats.failureCount || 0 : 0}`
      : `最近执行失败：${errorMessage || '未附带错误说明'}`,
    errorMessage,
  };
}

function buildProbeItem({ key, label, source, scope = 'TENANT', lastAt, healthyMinutes, warningMinutes, detail }) {
  const freshness = probeStatus(lastAt, healthyMinutes, warningMinutes);
  return {
    key,
    label,
    source,
    scope,
    status: freshness.status,
    lastAt: lastAt || '',
    ageMinutes: freshness.ageMinutes,
    freshnessText: formatAgeText(freshness.ageMinutes),
    detail,
  };
}

function ensureSystemScope(session, tenantId) {
  const finalTenantId = sanitizeText(tenantId || session.currentTenantId);
  if (finalTenantId) {
    const membership = ensureTenantReadAccess(session, 'TECHNICIAN', finalTenantId);
    return {
      tenantId: finalTenantId,
      membership,
      platformOnly: false,
    };
  }

  assert(session?.platformAccess?.enabled, 'FORBIDDEN', '需要租户上下文或平台运营权限');
  return {
    tenantId: '',
    membership: null,
    platformOnly: true,
  };
}

async function listLatestSchedulerItems() {
  const recentItems = await listDocsOrEmpty(COLLECTIONS.schedulerJobRuns, {}, {
    orderByField: 'finishedAt',
    orderByDirection: 'desc',
    limit: 80,
  });
  const latestMap = {};
  let latestRunAll = null;

  recentItems.forEach((item) => {
    if (!latestRunAll && item.type === 'RUN_ALL') {
      latestRunAll = item;
    }
    if (item.type === 'JOB' && item.jobName && !latestMap[item.jobName]) {
      latestMap[item.jobName] = item;
    }
  });

  return {
    latestRunAll,
    jobs: JOB_CATALOG.map((job) => buildSchedulerJobView(job, latestMap[job.jobName] || null)),
  };
}

async function loadTenantProbeItems(tenantId) {
  if (!tenantId) {
    return [];
  }

  const [weatherSnapshots, metricAggDaily, reportSnapshots, deliveryLogs, latestMetricRecords, latestProfitSnapshots] = await Promise.all([
    listDocsOrEmpty(COLLECTIONS.weatherSnapshots, { tenantId }, { orderByField: 'observeAt', orderByDirection: 'desc', limit: 1 }),
    listDocsOrEmpty(COLLECTIONS.metricAggDaily, { tenantId }, { orderByField: 'updatedAt', orderByDirection: 'desc', limit: 1 }),
    listDocsOrEmpty(COLLECTIONS.reportSnapshots, { tenantId, snapshotType: 'DAILY' }, { orderByField: 'generatedAt', orderByDirection: 'desc', limit: 1 }),
    listDocsOrEmpty(COLLECTIONS.messageDeliveryLogs, { tenantId }, { orderByField: 'createdAt', orderByDirection: 'desc', limit: 1 }),
    listDocsOrEmpty(COLLECTIONS.metricRecords, { tenantId }, { orderByField: 'ts', orderByDirection: 'desc', limit: 1 }),
    listDocsOrEmpty(COLLECTIONS.profitSnapshots, { tenantId }, { orderByField: 'snapshotDate', orderByDirection: 'desc', limit: 1 }),
  ]);

  const weather = weatherSnapshots[0] || null;
  const aggregate = metricAggDaily[0] || null;
  const report = reportSnapshots[0] || null;
  const delivery = deliveryLogs[0] || null;
  const latestMetric = latestMetricRecords[0] || null;
  const latestProfit = latestProfitSnapshots[0] || null;

  return [
    buildProbeItem({
      key: 'weather',
      label: '天气快照',
      source: 'weather_snapshots',
      lastAt: weather && (weather.observeAt || weather.updatedAt),
      healthyMinutes: 240,
      warningMinutes: 1440,
      detail: weather
        ? `${weather.farmName || '当前场区'} 最近来源 ${weather.source || 'unknown'}。`
        : '当前租户还没有天气快照。',
    }),
    buildProbeItem({
      key: 'metrics',
      label: '指标聚合',
      source: 'metric_agg_daily',
      lastAt: aggregate && (aggregate.updatedAt || aggregate.createdAt),
      healthyMinutes: 720,
      warningMinutes: 2880,
      detail: aggregate
        ? `最近聚合日期 ${aggregate.bucketDate || '未标注'}；指标 ${aggregate.indicatorCode || '未命名'}。`
        : latestMetric
          ? '已有原始指标记录，但还没有最近聚合结果。'
          : '当前租户还没有指标聚合结果。',
    }),
    buildProbeItem({
      key: 'reports',
      label: '日报快照',
      source: 'report_snapshots',
      lastAt: report && (report.generatedAt || report.updatedAt || report.createdAt),
      healthyMinutes: 1440,
      warningMinutes: 4320,
      detail: report
        ? `最近日报 ${report.dateKey || '未标注日期'}；范围 ${report.scopeType || 'TENANT'}。`
        : '当前租户还没有日报快照。',
    }),
    buildProbeItem({
      key: 'delivery',
      label: '消息投递回执',
      source: 'message_delivery_logs',
      lastAt: delivery && (delivery.createdAt || delivery.deliveredAt),
      healthyMinutes: 1440,
      warningMinutes: 10080,
      detail: delivery
        ? `最近事件 ${delivery.eventType || '未标注'} / ${delivery.channel || '未标注'} / ${delivery.status || '未标注'}。`
        : '当前租户还没有最近消息投递回执。',
    }),
    buildProbeItem({
      key: 'profit',
      label: '利润快照',
      source: 'profit_snapshots',
      lastAt: latestProfit && (latestProfit.updatedAt || latestProfit.createdAt || latestProfit.snapshotDate),
      healthyMinutes: 2880,
      warningMinutes: 10080,
      detail: latestProfit
        ? `最近利润快照 ${latestProfit.snapshotDate || '未标注日期'}；预计利润 ${Number(latestProfit.estimatedProfit) || 0} 元。`
        : '当前租户还没有利润快照。',
    }),
  ];
}

async function loadGlobalProbeItems() {
  const latestSystemPrices = await listDocsOrEmpty(COLLECTIONS.marketPrices, { tenantId: 'system' }, {
    orderByField: 'priceDate',
    orderByDirection: 'desc',
    limit: 1,
  });
  const latestSystemPrice = latestSystemPrices[0] || null;
  return [
    buildProbeItem({
      key: 'market',
      label: '系统行情兜底',
      source: 'market_prices(system)',
      scope: 'GLOBAL',
      lastAt: latestSystemPrice ? `${latestSystemPrice.priceDate || ''}T00:00:00.000Z` : '',
      healthyMinutes: 2880,
      warningMinutes: 10080,
      detail: latestSystemPrice
        ? `最近兜底行情日期 ${latestSystemPrice.priceDate || '未标注'}；物种 ${latestSystemPrice.speciesCode || '未标注'}。`
        : '当前还没有系统级行情兜底记录。',
    }),
  ];
}

async function getSystemStatus({ session, payload = {} }) {
  const scope = ensureSystemScope(session, payload.tenantId);
  const [scheduler, tenantProbes, globalProbes] = await Promise.all([
    listLatestSchedulerItems(),
    loadTenantProbeItems(scope.tenantId),
    loadGlobalProbeItems(),
  ]);

  return {
    scope: {
      tenantId: scope.tenantId,
      accessMode: scope.membership?.accessMode || (scope.platformOnly ? 'PLATFORM' : 'TENANT'),
      role: scope.membership?.role || (session?.platformAccess?.role || 'VIEWER'),
      platformOnly: scope.platformOnly,
    },
    scheduler,
    probes: [...tenantProbes, ...globalProbes],
  };
}

module.exports = {
  getSystemStatus,
};
