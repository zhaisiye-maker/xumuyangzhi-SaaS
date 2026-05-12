const cloud = require('wx-server-sdk');
const weatherSync = require('./jobs/weather-sync');
const marketSync = require('./jobs/market-sync');
const aggregateMetrics = require('./jobs/aggregate-metrics');
const buildReportSnapshots = require('./jobs/build-report-snapshots');
const pushDailyReport = require('./jobs/push-daily-report');
const pushRoleNotifications = require('./jobs/push-role-notifications');
const { buildRunAllSummary, buildRunId, persistRunRecord, runJob } = require('./lib/job-runner');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const jobs = {
  weatherSync,
  marketSync,
  aggregateMetrics,
  buildReportSnapshots,
  pushDailyReport,
  pushRoleNotifications,
};

exports.main = async (event = {}) => {
  const jobName = event.jobName || 'aggregateMetrics';
  const runId = buildRunId(event);

  if (jobName === 'runAll') {
    const jobResults = [];
    for (const [name, handler] of Object.entries(jobs)) {
      jobResults.push(await runJob(name, handler, db, event, { runId }));
    }
    const summary = buildRunAllSummary(runId, jobResults);
    console.log('[scheduler]', JSON.stringify({ type: 'scheduler-run-summary', ...summary }));
    await persistRunRecord(db, {
      docId: `RUN_ALL__${runId}`,
      type: 'RUN_ALL',
      status: summary.success ? 'SUCCESS' : 'FAILED',
      jobName: 'runAll',
      ...summary,
    });
    return {
      ...summary,
      results: jobResults,
    };
  }

  if (!jobs[jobName]) {
    return { success: false, runId, message: `不支持的 jobName: ${jobName}` };
  }

  return runJob(jobName, jobs[jobName], db, event, { runId });
};
