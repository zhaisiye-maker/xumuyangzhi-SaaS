function nowIso() {
  return new Date().toISOString();
}

function buildRunId(event = {}) {
  const explicitRunId = String(event.runId || '').trim();
  if (explicitRunId) {
    return explicitRunId;
  }
  return `scheduler-${Date.now()}`;
}

function normalizeCount(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function normalizeError(error) {
  if (!error) {
    return {
      code: '',
      message: '未知错误',
      step: '',
      batchId: '',
      details: {},
    };
  }
  return {
    code: error.errCode || error.code || '',
    message: error.errMsg || error.message || '任务执行失败',
    step: String(error.step || error.stage || '').trim(),
    batchId: String(error.batchId || error.cursor || '').trim(),
    details: error.details && typeof error.details === 'object' ? error.details : {},
  };
}

function normalizeWarning(item) {
  if (!item) {
    return null;
  }
  if (typeof item === 'string') {
    return {
      code: '',
      message: item,
      count: 1,
      details: {},
    };
  }
  return {
    code: String(item.code || '').trim(),
    message: String(item.message || item.note || '任务告警').trim(),
    count: normalizeCount(item.count, 1),
    details: item.details && typeof item.details === 'object' ? item.details : {},
  };
}

function normalizeStep(step = {}, index = 0) {
  const successCount = normalizeCount(step.successCount ?? step.succeededCount, 0);
  const failureCount = normalizeCount(step.failureCount ?? step.failedCount, 0);
  const skippedCount = normalizeCount(step.skippedCount ?? step.skipCount, 0);
  const processedFallback = successCount + failureCount + skippedCount;
  return {
    name: String(step.name || step.step || `step-${index + 1}`).trim(),
    scannedCount: normalizeCount(step.scannedCount ?? step.totalCount ?? step.inputCount, processedFallback),
    processedCount: normalizeCount(step.processedCount ?? step.outputCount ?? step.handledCount, processedFallback),
    successCount,
    failureCount,
    skippedCount,
    note: String(step.note || step.message || '').trim(),
  };
}

function sumStepCounts(steps = []) {
  return steps.reduce((result, item) => ({
    scannedCount: result.scannedCount + (Number(item.scannedCount) || 0),
    processedCount: result.processedCount + (Number(item.processedCount) || 0),
    successCount: result.successCount + (Number(item.successCount) || 0),
    failureCount: result.failureCount + (Number(item.failureCount) || 0),
    skippedCount: result.skippedCount + (Number(item.skippedCount) || 0),
  }), {
    scannedCount: 0,
    processedCount: 0,
    successCount: 0,
    failureCount: 0,
    skippedCount: 0,
  });
}

function normalizeJobResult(result = {}) {
  const source = result && typeof result === 'object' && !Array.isArray(result)
    ? result
    : { metadata: { rawResult: result } };
  const steps = (Array.isArray(source.steps) ? source.steps : [])
    .map((item, index) => normalizeStep(item, index))
    .filter((item) => item.name);
  const stepCounts = sumStepCounts(steps);
  const rawStats = source.stats && typeof source.stats === 'object' ? source.stats : {};
  const metadata = source.metadata && typeof source.metadata === 'object' && !Array.isArray(source.metadata)
    ? { ...source.metadata }
    : {};

  if (!('stats' in source) && !('steps' in source) && !('warnings' in source) && !('metadata' in source)) {
    metadata.legacy = { ...source };
  }

  return {
    schemaVersion: 1,
    stats: {
      scannedCount: normalizeCount(rawStats.scannedCount, stepCounts.scannedCount),
      processedCount: normalizeCount(rawStats.processedCount, stepCounts.processedCount),
      successCount: normalizeCount(rawStats.successCount, stepCounts.successCount),
      failureCount: normalizeCount(rawStats.failureCount, stepCounts.failureCount),
      skippedCount: normalizeCount(rawStats.skippedCount, stepCounts.skippedCount),
    },
    steps,
    warnings: (Array.isArray(source.warnings) ? source.warnings : [])
      .map(normalizeWarning)
      .filter(Boolean),
    metadata,
  };
}

function createJobResult(payload = {}) {
  return normalizeJobResult(payload);
}

function writeJobLog(level, payload) {
  const method = level === 'error' ? console.error : console.log;
  method('[scheduler]', JSON.stringify(payload));
}

async function persistRunRecord(db, payload = {}) {
  if (!db || typeof db.collection !== 'function') {
    return false;
  }

  const docId = payload.docId || `${payload.type || 'JOB'}__${payload.jobName || 'runAll'}__${payload.runId || Date.now()}`;
  const { docId: ignoredDocId, ...rest } = payload;

  try {
    await db.collection('scheduler_job_runs').doc(docId).set({
      data: {
        ...rest,
        createdAt: rest.createdAt || nowIso(),
        updatedAt: nowIso(),
      },
    });
    return true;
  } catch (error) {
    writeJobLog('error', {
      type: 'scheduler-log-persist-failed',
      jobName: payload.jobName || '',
      runId: payload.runId || '',
      error: normalizeError(error),
    });
    return false;
  }
}

async function runJob(jobName, handler, db, event = {}, options = {}) {
  const startedAt = nowIso();
  const startedMs = Date.now();
  const runId = options.runId || buildRunId(event);

  try {
    const result = normalizeJobResult(await handler(db, event));
    const summary = {
      runId,
      jobName,
      success: true,
      startedAt,
      finishedAt: nowIso(),
      durationMs: Date.now() - startedMs,
      result,
    };
    writeJobLog('info', { type: 'scheduler-job-summary', ...summary });
    await persistRunRecord(db, {
      docId: `JOB__${jobName}__${runId}`,
      type: 'JOB',
      status: 'SUCCESS',
      ...summary,
    });
    return summary;
  } catch (error) {
    const failure = {
      runId,
      jobName,
      success: false,
      startedAt,
      finishedAt: nowIso(),
      durationMs: Date.now() - startedMs,
      error: normalizeError(error),
    };
    writeJobLog('error', { type: 'scheduler-job-summary', ...failure });
    await persistRunRecord(db, {
      docId: `JOB__${jobName}__${runId}`,
      type: 'JOB',
      status: 'FAILED',
      ...failure,
    });
    return failure;
  }
}

function buildRunAllSummary(runId, jobResults = []) {
  const startedAt = jobResults[0] ? jobResults[0].startedAt : nowIso();
  const finishedAt = jobResults[jobResults.length - 1] ? jobResults[jobResults.length - 1].finishedAt : startedAt;
  const successCount = jobResults.filter((item) => item.success).length;
  const failedJobs = jobResults.filter((item) => !item.success).map((item) => item.jobName);
  return {
    runId,
    success: failedJobs.length === 0,
    startedAt,
    finishedAt,
    durationMs: jobResults.reduce((total, item) => total + (Number(item.durationMs) || 0), 0),
    jobCount: jobResults.length,
    successCount,
    failureCount: failedJobs.length,
    failedJobs,
  };
}

module.exports = {
  buildRunId,
  buildRunAllSummary,
  createJobResult,
  normalizeJobResult,
  persistRunRecord,
  runJob,
};
