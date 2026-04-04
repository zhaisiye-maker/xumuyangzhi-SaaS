const { callBff } = require('./cloud');

function getProfitOverview(payload) {
  return callBff('getProfitOverview', payload);
}

function writeCostLedger(payload) {
  return callBff('writeCostLedger', payload);
}

function writeMarketPrice(payload) {
  return callBff('writeMarketPrice', payload);
}

function listCostLedger(payload) {
  return callBff('listCostLedger', payload);
}

function listMarketPrices(payload) {
  return callBff('listMarketPrices', payload);
}

function writeProfitSnapshot(payload) {
  return callBff('writeProfitSnapshot', payload);
}

function generateProfitSnapshot(payload) {
  return callBff('generateProfitSnapshot', payload);
}

module.exports = {
  getProfitOverview,
  listCostLedger,
  writeCostLedger,
  listMarketPrices,
  writeMarketPrice,
  writeProfitSnapshot,
  generateProfitSnapshot,
};
