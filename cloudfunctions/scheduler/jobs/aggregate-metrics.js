function bucketHour(value) {
  const date = new Date(value);
  date.setMinutes(0, 0, 0);
  return date.toISOString();
}

function bucketDay(value) {
  return new Date(value).toISOString().slice(0, 10);
}

module.exports = async function aggregateMetrics(db) {
  const result = await db.collection('metric_records').orderBy('ts', 'desc').limit(200).get();
  const records = result.data || [];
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

  await Promise.all(Object.keys(hourlyMap).map((key) => db.collection('metric_agg_hourly').doc(key).set({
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

  await Promise.all(Object.keys(dailyMap).map((key) => db.collection('metric_agg_daily').doc(key).set({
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

  return {
    sourceRecords: records.length,
    hourlyBuckets: Object.keys(hourlyMap).length,
    dailyBuckets: Object.keys(dailyMap).length,
  };
};
