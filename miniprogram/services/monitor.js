const { callBff } = require('./cloud');

function getMonitorOverview(payload) {
  return callBff('getMonitorOverview', payload);
}

function listMetricRecords(payload) {
  return callBff('listMetricRecords', payload);
}

function writeMetricRecord(payload) {
  return callBff('writeMetricRecord', payload);
}

module.exports = {
  getMonitorOverview,
  listMetricRecords,
  writeMetricRecord,
};
