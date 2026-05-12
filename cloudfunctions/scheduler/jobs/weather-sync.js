const { createJobResult } = require('../lib/job-runner');
const { nowIso } = require('../lib/notification');
const { listAllDocs } = require('../lib/query');

function normalizeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function buildSyntheticWeather(farm = {}) {
  const seed = `${farm._id || ''}${farm.farmName || ''}${farm.region || ''}`.split('').reduce((total, char) => total + char.charCodeAt(0), 0);
  const temperature = 22 + (seed % 12);
  const humidity = 58 + (seed % 25);
  const weatherText = ['晴', '多云', '阴', '阵雨'][seed % 4];
  const windLevel = `${2 + (seed % 4)}级`;
  return {
    source: 'synthetic-weather',
    current: {
      temperature,
      humidity,
      weatherText,
      windLevel,
    },
    forecast: Array.from({ length: 6 }).map((_, index) => ({
      hourOffset: index + 1,
      temperature: temperature + ((index % 3) - 1),
      humidity: humidity + (index % 5) - 2,
      weatherText,
    })),
    alerts: humidity > 78 || temperature > 32 ? ['环境波动较大，请加强巡检'] : [],
  };
}

async function fetchOpenMeteo(location = {}) {
  if (typeof fetch !== 'function') {
    throw new Error('当前运行时不支持 fetch');
  }
  const lat = normalizeNumber(location.lat, NaN);
  const lng = normalizeNumber(location.lng, NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error('缺少经纬度');
  }
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&hourly=temperature_2m,relative_humidity_2m,weather_code&forecast_days=1&timezone=Asia%2FShanghai`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`天气接口失败: ${response.status}`);
  }
  const data = await response.json();
  return {
    source: 'open-meteo',
    current: {
      temperature: normalizeNumber(data.current && data.current.temperature_2m),
      humidity: normalizeNumber(data.current && data.current.relative_humidity_2m),
      weatherText: String((data.current && data.current.weather_code) || ''),
      windLevel: `${normalizeNumber(data.current && data.current.wind_speed_10m)} km/h`,
    },
    forecast: ((data.hourly && data.hourly.time) || []).slice(0, 6).map((time, index) => ({
      hourOffset: index + 1,
      at: time,
      temperature: normalizeNumber(data.hourly.temperature_2m[index]),
      humidity: normalizeNumber(data.hourly.relative_humidity_2m[index]),
      weatherText: String(data.hourly.weather_code[index] || ''),
    })),
    alerts: [],
  };
}

module.exports = async function weatherSync(db) {
  const farms = await listAllDocs(db, 'farms', { status: 'ACTIVE' }, { batchSize: 100 });
  const bucket = new Date().toISOString().slice(0, 13);
  const snapshots = [];
  const fallbackFarmIds = [];
  let fallbackCount = 0;

  for (const farm of farms) {
    const location = farm.location || ((farm.metadata || {}).location) || {};
    let weather;
    try {
      weather = await fetchOpenMeteo(location);
    } catch (error) {
      weather = buildSyntheticWeather(farm);
      fallbackCount += 1;
      if (fallbackFarmIds.length < 5) {
        fallbackFarmIds.push(String(farm._id || ''));
      }
    }
    const observedAt = nowIso();
    const snapshot = {
      _id: `weather__${farm._id}__${bucket}`,
      tenantId: farm.tenantId,
      farmId: farm._id,
      farmName: farm.farmName || '',
      region: farm.region || '',
      observeAt: observedAt,
      location,
      source: weather.source,
      current: weather.current,
      forecast: weather.forecast,
      alerts: weather.alerts,
      createdAt: observedAt,
      updatedAt: observedAt,
    };
    await db.collection('weather_snapshots').doc(snapshot._id).set({ data: snapshot });
    snapshots.push(snapshot);
  }

  return createJobResult({
    stats: {
      scannedCount: farms.length,
      processedCount: snapshots.length,
      successCount: snapshots.length,
      failureCount: 0,
      skippedCount: 0,
    },
    steps: [
      {
        name: 'load-active-farms',
        scannedCount: farms.length,
        processedCount: farms.length,
        successCount: farms.length,
        note: '扫描 ACTIVE 场区并准备天气抓取。',
      },
      {
        name: 'write-weather-snapshots',
        scannedCount: farms.length,
        processedCount: snapshots.length,
        successCount: snapshots.length,
        note: `bucket=${bucket}`,
      },
    ],
    warnings: fallbackCount
      ? [{
        code: 'WEATHER_SOURCE_FALLBACK',
        message: '部分场区缺少实时天气，已回退模拟天气。',
        count: fallbackCount,
        details: { sampleFarmIds: fallbackFarmIds },
      }]
      : [],
    metadata: {
      bucket,
      primarySource: 'open-meteo',
      fallbackSource: 'synthetic-weather',
      previewSnapshotId: snapshots[0] ? snapshots[0]._id : '',
    },
  });
};
