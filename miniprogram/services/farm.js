const { callBff } = require('./cloud');

function listFarms(tenantId, status) {
  return callBff('listFarms', { tenantId, status });
}

function createFarm(payload) {
  return callBff('createFarm', payload);
}

function updateFarm(payload) {
  return callBff('updateFarm', payload);
}

function listUnits(payload) {
  return callBff('listUnits', payload);
}

function createUnit(payload) {
  return callBff('createUnit', payload);
}

function updateUnit(payload) {
  return callBff('updateUnit', payload);
}

module.exports = {
  listFarms,
  createFarm,
  updateFarm,
  listUnits,
  createUnit,
  updateUnit,
};
