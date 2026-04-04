const { callBff } = require('./cloud');

function getRoleDashboard(payload) {
  return callBff('getRoleDashboard', payload);
}

function getFarmReport(payload) {
  return callBff('getFarmReport', payload);
}

function getTenantReport(payload) {
  return callBff('getTenantReport', payload);
}

function listSubordinateMetrics(payload) {
  return callBff('listSubordinateMetrics', payload);
}

function listSubordinateTasks(payload) {
  return callBff('listSubordinateTasks', payload);
}

function listReportSnapshots(payload) {
  return callBff('listReportSnapshots', payload);
}

module.exports = {
  getRoleDashboard,
  getFarmReport,
  getTenantReport,
  listSubordinateMetrics,
  listSubordinateTasks,
  listReportSnapshots,
};
