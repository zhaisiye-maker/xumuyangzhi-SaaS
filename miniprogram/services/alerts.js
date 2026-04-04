const { callBff } = require('./cloud');

function listAlerts(payload) {
  return callBff('listAlerts', payload);
}

function getAlertSummary(payload) {
  return callBff('getAlertSummary', payload);
}

function updateAlertStatus(payload) {
  return callBff('updateAlertStatus', payload);
}

function createAlert(payload) {
  return callBff('createAlert', payload);
}

module.exports = {
  listAlerts,
  getAlertSummary,
  updateAlertStatus,
  createAlert,
};
