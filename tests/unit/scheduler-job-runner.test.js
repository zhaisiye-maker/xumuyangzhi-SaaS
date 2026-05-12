const test = require('node:test');
const assert = require('node:assert/strict');

const jobRunner = require('../../cloudfunctions/scheduler/lib/job-runner');

test('normalizeJobResult 会归一化步骤统计与告警结构', () => {
  const result = jobRunner.normalizeJobResult({
    steps: [
      {
        step: 'weather-sync',
        totalCount: 3,
        succeededCount: 2,
        failedCount: 1,
        message: '完成同步',
      },
    ],
    warnings: ['天气接口触发回退'],
    metadata: { source: 'unit-test' },
  });

  assert.equal(result.schemaVersion, 1);
  assert.deepEqual(result.stats, {
    scannedCount: 3,
    processedCount: 3,
    successCount: 2,
    failureCount: 1,
    skippedCount: 0,
  });
  assert.deepEqual(result.steps, [
    {
      name: 'weather-sync',
      scannedCount: 3,
      processedCount: 3,
      successCount: 2,
      failureCount: 1,
      skippedCount: 0,
      note: '完成同步',
    },
  ]);
  assert.deepEqual(result.warnings, [
    {
      code: '',
      message: '天气接口触发回退',
      count: 1,
      details: {},
    },
  ]);
  assert.deepEqual(result.metadata, { source: 'unit-test' });
});

test('normalizeJobResult 会保留 legacy 结果并为原始值生成 metadata', () => {
  const legacyResult = jobRunner.normalizeJobResult({ scannedCount: 5, customFlag: true });
  const rawValueResult = jobRunner.normalizeJobResult('ok');

  assert.deepEqual(legacyResult.metadata, {
    legacy: { scannedCount: 5, customFlag: true },
  });
  assert.deepEqual(rawValueResult.metadata, {
    rawResult: 'ok',
  });
});

test('runJob 成功时会输出统一 scheduler-job-summary 日志', async () => {
  const logCalls = [];
  const originalLog = console.log;
  console.log = (...args) => {
    logCalls.push(args);
  };

  try {
    const summary = await jobRunner.runJob(
      'weatherSync',
      async () => ({
        stats: { scannedCount: 2, processedCount: 2, successCount: 2 },
        steps: [{ name: 'sync', scannedCount: 2, processedCount: 2, successCount: 2 }],
      }),
      {},
      { runId: 'custom-run' },
      { runId: 'custom-run' },
    );

    assert.equal(summary.success, true);
    assert.equal(summary.runId, 'custom-run');
    assert.equal(summary.result.schemaVersion, 1);
    assert.equal(logCalls.length, 1);
    assert.equal(logCalls[0][0], '[scheduler]');
    const payload = JSON.parse(logCalls[0][1]);
    assert.equal(payload.type, 'scheduler-job-summary');
    assert.equal(payload.success, true);
    assert.equal(payload.result.stats.successCount, 2);
  } finally {
    console.log = originalLog;
  }
});

test('runJob 失败时会输出规范化错误并汇总 runAll 结果', async () => {
  const errorCalls = [];
  const originalError = console.error;
  console.error = (...args) => {
    errorCalls.push(args);
  };

  try {
    const failed = await jobRunner.runJob(
      'pushDailyReport',
      async () => {
        const error = new Error('推送失败');
        error.code = 'PUSH_FAILED';
        error.step = 'dispatch';
        error.batchId = 'batch-1';
        error.details = { channel: 'sms' };
        throw error;
      },
      {},
      { runId: 'run-2' },
      { runId: 'run-2' },
    );

    assert.equal(failed.success, false);
    assert.deepEqual(failed.error, {
      code: 'PUSH_FAILED',
      message: '推送失败',
      step: 'dispatch',
      batchId: 'batch-1',
      details: { channel: 'sms' },
    });
    assert.equal(errorCalls.length, 1);
    const payload = JSON.parse(errorCalls[0][1]);
    assert.equal(payload.type, 'scheduler-job-summary');
    assert.equal(payload.success, false);
    assert.equal(payload.error.code, 'PUSH_FAILED');

    const runSummary = jobRunner.buildRunAllSummary('run-2', [
      {
        runId: 'run-2',
        jobName: 'weatherSync',
        success: true,
        startedAt: '2026-05-09T00:00:00.000Z',
        finishedAt: '2026-05-09T00:00:02.000Z',
        durationMs: 2000,
      },
      failed,
    ]);

    assert.equal(runSummary.success, false);
    assert.equal(runSummary.jobCount, 2);
    assert.equal(runSummary.successCount, 1);
    assert.equal(runSummary.failureCount, 1);
    assert.deepEqual(runSummary.failedJobs, ['pushDailyReport']);
    assert.ok(runSummary.durationMs >= 2000);
  } finally {
    console.error = originalError;
  }
});
