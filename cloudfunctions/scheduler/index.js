const cloud = require('wx-server-sdk');
const weatherSync = require('./jobs/weather-sync');
const marketSync = require('./jobs/market-sync');
const aggregateMetrics = require('./jobs/aggregate-metrics');
const buildReportSnapshots = require('./jobs/build-report-snapshots');
const pushDailyReport = require('./jobs/push-daily-report');
const pushRoleNotifications = require('./jobs/push-role-notifications');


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

  if (jobName === 'runAll') {
    const results = {};
    for (const [name, handler] of Object.entries(jobs)) {
      results[name] = await handler(db, event);
    }
    return { success: true, results };
  }

  if (!jobs[jobName]) {
    return { success: false, message: `不支持的 jobName: ${jobName}` };
  }

  const result = await jobs[jobName](db, event);
  return {
    success: true,
    jobName,
    result,
  };
};
