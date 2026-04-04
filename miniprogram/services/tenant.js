const { callBff } = require('./cloud');

function createTenant(payload) {
  return callBff('createTenant', payload);
}

function listTenants() {
  return callBff('listTenants');
}

function getTenantProfile(tenantId) {
  return callBff('getTenantProfile', { tenantId });
}

function updateTenantProfile(payload) {
  return callBff('updateTenantProfile', payload);
}

function listMembers(tenantId) {
  return callBff('listMembers', { tenantId });
}

function upsertMember(payload) {
  return callBff('upsertMember', payload);
}

function listMyTasks(payloadOrTenantId) {
  const payload = typeof payloadOrTenantId === 'string'
    ? { tenantId: payloadOrTenantId }
    : (payloadOrTenantId || {});
  return callBff('listMyTasks', payload);
}

function updateMyTaskStatus(payload) {
  return callBff('updateMyTaskStatus', payload);
}

module.exports = {
  createTenant,
  listTenants,
  getTenantProfile,
  updateTenantProfile,
  listMembers,
  upsertMember,
  listMyTasks,
  updateMyTaskStatus,
};
