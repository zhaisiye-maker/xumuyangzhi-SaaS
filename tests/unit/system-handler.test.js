const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { loadWithMocks } = require('../helpers/module-mocks');

const systemModulePath = path.join(__dirname, '../../cloudfunctions/bff/handlers/system');

function buildSession(overrides = {}) {
  return {
    currentTenantId: 'tenant-a',
    openid: 'owner-openid',
    platformAccess: { enabled: false, role: '', displayName: '', scope: '' },
    ...overrides,
  };
}

test('getSystemStatus 会聚合最近调度摘要与关键探针结果', async () => {
  const listCalls = [];
  const { module: systemHandler, restore } = loadWithMocks(systemModulePath, {
    '../lib/db': {
      COLLECTIONS: {
        schedulerJobRuns: 'scheduler_job_runs',
        weatherSnapshots: 'weather_snapshots',
        metricAggDaily: 'metric_agg_daily',
        reportSnapshots: 'report_snapshots',
        messageDeliveryLogs: 'message_delivery_logs',
        metricRecords: 'metric_records',
        profitSnapshots: 'profit_snapshots',
        marketPrices: 'market_prices',
      },
      listDocs: async (collectionName) => {
        listCalls.push(collectionName);
        if (collectionName === 'scheduler_job_runs') {
          return [
            {
              type: 'RUN_ALL',
              runId: 'run-all-1',
              success: true,
              jobCount: 6,
              failureCount: 0,
              finishedAt: '2026-05-09T10:00:00.000Z',
            },
            {
              type: 'JOB',
              jobName: 'weatherSync',
              success: true,
              runId: 'run-weather-1',
              finishedAt: '2026-05-09T10:05:00.000Z',
              durationMs: 1800,
              result: { stats: { successCount: 8, failureCount: 0 }, warnings: [] },
            },
            {
              type: 'JOB',
              jobName: 'pushDailyReport',
              success: false,
              runId: 'run-report-1',
              finishedAt: '2026-05-09T09:30:00.000Z',
              durationMs: 2600,
              error: { message: '日报投递失败' },
            },
          ];
        }
        if (collectionName === 'weather_snapshots') {
          return [{ observeAt: '2026-05-09T09:50:00.000Z', source: 'open-meteo', farmName: '一号场' }];
        }
        if (collectionName === 'metric_agg_daily') {
          return [{ updatedAt: '2026-05-09T08:00:00.000Z', bucketDate: '2026-05-09', indicatorCode: 'temperature' }];
        }
        if (collectionName === 'report_snapshots') {
          return [{ generatedAt: '2026-05-09T07:00:00.000Z', dateKey: '2026-05-09', scopeType: 'TENANT' }];
        }
        if (collectionName === 'message_delivery_logs') {
          return [{ createdAt: '2026-05-09T06:00:00.000Z', eventType: 'DAILY_REPORT', channel: 'INBOX', status: 'SUCCESS' }];
        }
        if (collectionName === 'metric_records') {
          return [{ ts: '2026-05-09T08:30:00.000Z' }];
        }
        if (collectionName === 'profit_snapshots') {
          return [{ updatedAt: '2026-05-08T23:00:00.000Z', snapshotDate: '2026-05-08', estimatedProfit: 1280 }];
        }
        if (collectionName === 'market_prices') {
          return [{ priceDate: '2026-05-09', speciesCode: 'pig' }];
        }
        return [];
      },
    },
    '../lib/tenant-guard': {
      ensureTenantReadAccess: () => ({ tenantId: 'tenant-a', role: 'OWNER', accessMode: 'TENANT' }),
    },
  });

  try {
    const result = await systemHandler.getSystemStatus({
      session: buildSession(),
      payload: { tenantId: 'tenant-a' },
    });

    assert.equal(result.scope.tenantId, 'tenant-a');
    assert.equal(result.scheduler.jobs.length, 6);
    assert.equal(result.scheduler.jobs.find((item) => item.jobName === 'weatherSync').status, 'SUCCESS');
    assert.equal(result.scheduler.jobs.find((item) => item.jobName === 'pushDailyReport').status, 'FAILED');
    assert.equal(result.scheduler.latestRunAll.runId, 'run-all-1');
    assert.ok(result.probes.some((item) => item.key === 'weather'));
    assert.ok(result.probes.some((item) => item.key === 'market'));
    assert.ok(listCalls.includes('scheduler_job_runs'));
  } finally {
    restore();
  }
});

test('getSystemStatus 允许平台模式在无附带租户时只读全局摘要', async () => {
  const { module: systemHandler, restore } = loadWithMocks(systemModulePath, {
    '../lib/db': {
      COLLECTIONS: {
        schedulerJobRuns: 'scheduler_job_runs',
        weatherSnapshots: 'weather_snapshots',
        metricAggDaily: 'metric_agg_daily',
        reportSnapshots: 'report_snapshots',
        messageDeliveryLogs: 'message_delivery_logs',
        metricRecords: 'metric_records',
        profitSnapshots: 'profit_snapshots',
        marketPrices: 'market_prices',
      },
      listDocs: async (collectionName) => {
        if (collectionName === 'scheduler_job_runs') {
          return [];
        }
        if (collectionName === 'market_prices') {
          return [{ priceDate: '2026-05-09', speciesCode: 'pig' }];
        }
        return [];
      },
    },
    '../lib/tenant-guard': {
      ensureTenantReadAccess: () => {
        throw new Error('平台无租户上下文时不应调用 ensureTenantReadAccess');
      },
    },
  });

  try {
    const result = await systemHandler.getSystemStatus({
      session: buildSession({
        currentTenantId: '',
        platformAccess: { enabled: true, role: 'VIEWER', displayName: '平台运营', scope: 'ALL' },
      }),
      payload: {},
    });

    assert.equal(result.scope.platformOnly, true);
    assert.equal(result.scope.tenantId, '');
    assert.equal(result.probes.length, 1);
    assert.equal(result.probes[0].key, 'market');
  } finally {
    restore();
  }
});
