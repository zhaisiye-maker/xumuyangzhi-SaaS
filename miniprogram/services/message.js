const { callBff } = require('./cloud');

function getMessageCenter(payload) {
  return callBff('getMessageCenter', payload);
}

function upsertMessageBinding(payload) {
  return callBff('upsertMessageBinding', payload);
}

function listNotificationRules(payload) {
  return callBff('listNotificationRules', payload);
}

function upsertNotificationRule(payload) {
  return callBff('upsertNotificationRule', payload);
}

function seedNotificationRules(payload) {
  return callBff('seedNotificationRules', payload);
}

function markMessageRead(payload) {
  return callBff('markMessageRead', payload);
}

function listMessageDeliveryLogs(payload) {
  return callBff('listMessageDeliveryLogs', payload);
}

module.exports = {
  getMessageCenter,
  upsertMessageBinding,
  listNotificationRules,
  upsertNotificationRule,
  seedNotificationRules,
  markMessageRead,
  listMessageDeliveryLogs,
};
