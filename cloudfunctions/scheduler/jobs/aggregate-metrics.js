const { createJobResult } = require('../lib/job-runner');
const { listAllDocs } = require('../lib/query');

function bucketHour(value) {
  const date = new Date(value);
  date.setMinutes(0, 0, 0);
  return date.toISOString();
}

function bucketDay(value) {
  return new Date(value).toISOString().slice(0, 10);
}

module.exports = async function aggregateMetrics(db) {
  const records = await listAllDocs(db, 'metric_records', {}, { orderByField: 'ts', orderByDirection: 'desc', batchSize: 100 });
  const hourlyMap = {};
  const dailyMap = {};

  records.forEach((item) => {
    const hourKey = [item.tenantId, item.farmId, item.unitId, item.indicatorCode, bucketHour(item.ts)].join('__');
    const dayKey = [item.tenantId, item.farmId, item.unitId, item.indicatorCode, bucketDay(item.ts)].join('__');
    if (!hourlyMap[hourKey]) {
      hourlyMap[hourKey] = { ...item, bucketStart: bucketHour(item.ts), total: 0, count: 0 };
    }
    if (!dailyMap[dayKey]) {
      dailyMap[dayKey] = { ...item, bucketDate: bucketDay(item.ts), total: 0, count: 0 };
    }
    hourlyMap[hourKey].total += Number(item.value) || 0;
    hourlyMap[hourKey].count += 1;
    dailyMap[dayKey].total += Number(item.value) || 0;
    dailyMap[dayKey].count += 1;
  });

  const hourlyKeys = Object.keys(hourlyMap);
  const dailyKeys = Object.keys(dailyMap);

  await Promise.all(hourlyKeys.map((key) => db.collection('metric_agg_hourly').doc(key).set({
    data: {
      tenantId: hourlyMap[key].tenantId,
      farmId: hourlyMap[key].farmId,
      unitId: hourlyMap[key].unitId,
      indicatorCode: hourlyMap[key].indicatorCode,
      bucketStart: hourlyMap[key].bucketStart,
      avgValue: hourlyMap[key].count ? hourlyMap[key].total / hourlyMap[key].count : 0,
      sampleCount: hourlyMap[key].count,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  })));

  await Promise.all(dailyKeys.map((key) => db.collection('metric_agg_daily').doc(key).set({
    data: {
      tenantId: dailyMap[key].tenantId,
      farmId: dailyMap[key].farmId,
      unitId: dailyMap[key].unitId,
      indicatorCode: dailyMap[key].indicatorCode,
      bucketDate: dailyMap[key].bucketDate,
      avgValue: dailyMap[key].count ? dailyMap[key].total / dailyMap[key].count : 0,
      sampleCount: dailyMap[key].count,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  })));

  return createJobResult({
    stats: {
      scannedCount: records.length,
      processedCount: records.length,
      successCount: records.length,
      failureCount: 0,
      skippedCount: 0,
    },
    steps: [
      {
        name: 'load-metric-records',
        scannedCount: records.length,
        processedCount: records.length,
        successCount: records.length,
        note: '按指标时间序读取原始监测记录。',
      },
      {
        name: 'build-hourly-buckets',
        scannedCount: records.length,
        processedCount: hourlyKeys.length,
        successCount: hourlyKeys.length,
        note: '按小时窗口聚合。',
      },
      {
        name: 'build-daily-buckets',
        scannedCount: records.length,
        processedCount: dailyKeys.length,
        successCount: dailyKeys.length,
        note: '按自然日窗口聚合。',
      },
      {
        name: 'write-aggregate-docs',
        scannedCount: hourlyKeys.length + dailyKeys.length,
        processedCount: hourlyKeys.length + dailyKeys.length,
        successCount: hourlyKeys.length + dailyKeys.length,
        note: '回写小时/日聚合结果。',
      },
    ],
    metadata: {
      sourceRecordCount: records.length,
      hourlyBucketCount: hourlyKeys.length,
      dailyBucketCount: dailyKeys.length,
    },
  });
};
