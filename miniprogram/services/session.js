const { callAuthSession, callBff } = require('./cloud');
const tenantContext = require('../utils/tenant-context');

async function fetchSession() {
  const result = await callAuthSession();
  const app = getApp();
  if (app && app.setSession) {
    app.setSession(result.data);
  }

  const resolvedContext = tenantContext.resolveContext(result.data);
  tenantContext.persistContext(resolvedContext);
  if (app && app.setTenantContext) {
    app.setTenantContext(resolvedContext);
  }

  return result.data;
}

function getSession() {
  const app = getApp();
  return (app && app.globalData && app.globalData.session) || null;
}

function getContext() {
  const app = getApp();
  return (app && app.globalData && app.globalData.tenantContext) || tenantContext.readContext();
}

async function switchTenant(tenantId) {
  await callBff('switchTenant', { tenantId });
  return fetchSession();
}

module.exports = {
  fetchSession,
  getSession,
  getContext,
  switchTenant,
};
