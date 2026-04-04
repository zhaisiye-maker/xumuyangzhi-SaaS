const { callBff } = require('./cloud');

function getDecisionContext(payload) {
  return callBff('getDecisionContext', payload);
}

function generateDecisionAdvice(payload) {
  return callBff('generateDecisionAdvice', payload);
}

function listAiAdviceRecords(payload) {
  return callBff('listAiAdviceRecords', payload);
}

module.exports = {
  getDecisionContext,
  generateDecisionAdvice,
  listAiAdviceRecords,
};
