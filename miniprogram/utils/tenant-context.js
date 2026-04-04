const STORAGE_KEY = 'smart-breeding-context';

function readContext() {
  try {
    return wx.getStorageSync(STORAGE_KEY) || {};
  } catch (error) {
    return {};
  }
}

function persistContext(context) {
  try {
    wx.setStorageSync(STORAGE_KEY, context || {});
  } catch (error) {
    console.error('persist context failed', error);
  }
}

function resolveContext(session) {
  const stored = readContext();
  const memberships = (session && session.memberships) || [];
  const tenantIds = memberships.map((item) => item.tenantId);
  const tenantId = tenantIds.includes(stored.tenantId)
    ? stored.tenantId
    : (session && session.currentTenantId) || '';

  return {
    tenantId,
    farmId: stored.farmId || '',
    unitId: stored.unitId || '',
  };
}

module.exports = {
  readContext,
  persistContext,
  resolveContext,
};
