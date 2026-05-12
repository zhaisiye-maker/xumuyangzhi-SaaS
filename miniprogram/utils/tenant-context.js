const STORAGE_KEY = 'smart-breeding-context';

function normalizeIdList(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return Array.from(new Set(value.map((item) => String(item || '').trim()).filter(Boolean)));
}

function readContext() {
  try {
    return wx.getStorageSync(STORAGE_KEY) || {};
  } catch (error) {
    return {};
  }
}

function syncAppContext(context) {
  try {
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && app.setTenantContext) {
      app.setTenantContext(context || {});
    }
  } catch (error) {
    // ignore sync error to avoid blocking page flow
  }
}

function persistContext(context) {
  const safeContext = context || {};
  try {
    wx.setStorageSync(STORAGE_KEY, safeContext);
    syncAppContext(safeContext);
  } catch (error) {
    console.error('persist context failed', error);
  }
}

function hasScopedAccess(scopedIds = [], targetId = '') {
  const finalTargetId = String(targetId || '').trim();
  if (!finalTargetId) {
    return false;
  }
  return !scopedIds.length || scopedIds.includes(finalTargetId);
}

function normalizeContextValue(context = {}) {
  return {
    tenantId: String(context.tenantId || '').trim(),
    farmId: String(context.farmId || '').trim(),
    unitId: String(context.unitId || '').trim(),
  };
}

function resolveMembership(session, tenantId = '') {
  const memberships = Array.isArray(session && session.memberships) ? session.memberships : [];
  return memberships.find((item) => item.tenantId === tenantId) || {};
}

function filterVisibleFarms(farms = [], tenantId = '', allowedFarmIds = []) {
  return (Array.isArray(farms) ? farms : []).filter((item) => {
    if (!item || !item._id) {
      return false;
    }
    if (tenantId && item.tenantId && item.tenantId !== tenantId) {
      return false;
    }
    return !allowedFarmIds.length || allowedFarmIds.includes(item._id);
  });
}

function filterVisibleUnits(units = [], farmId = '', allowedUnitIds = []) {
  return (Array.isArray(units) ? units : []).filter((item) => {
    if (!item || !item._id) {
      return false;
    }
    if (farmId && item.farmId && item.farmId !== farmId) {
      return false;
    }
    return !allowedUnitIds.length || allowedUnitIds.includes(item._id);
  });
}

function resolveContext(session, storedContext = readContext()) {
  const stored = normalizeContextValue(storedContext);
  const memberships = Array.isArray(session && session.memberships) ? session.memberships : [];
  const tenantIds = memberships.map((item) => item.tenantId).filter(Boolean);
  const tenantId = tenantIds.includes(stored.tenantId)
    ? stored.tenantId
    : String((session && session.currentTenantId) || '');
  const tenantChanged = tenantId !== stored.tenantId;
  const currentMembership = resolveMembership(session, tenantId);
  const allowedFarmIds = normalizeIdList(currentMembership.farmIds);
  const allowedUnitIds = normalizeIdList(currentMembership.unitIds);
  const persistedFarmId = tenantChanged ? '' : stored.farmId;
  const farmId = hasScopedAccess(allowedFarmIds, persistedFarmId) ? persistedFarmId : '';
  const persistedUnitId = tenantChanged || !farmId ? '' : stored.unitId;
  const unitId = hasScopedAccess(allowedUnitIds, persistedUnitId) ? persistedUnitId : '';

  return {
    tenantId,
    farmId,
    unitId,
  };
}

function resolveScopedContext(session, context = readContext(), options = {}) {
  const baseContext = resolveContext(session, context);
  const membership = resolveMembership(session, baseContext.tenantId);
  const allowedFarmIds = normalizeIdList(membership.farmIds);
  const allowedUnitIds = normalizeIdList(membership.unitIds);
  const visibleFarms = filterVisibleFarms(options.farms, baseContext.tenantId, allowedFarmIds);
  const validFarm = visibleFarms.find((item) => item._id === baseContext.farmId);
  const fallbackFarm = options.autoSelectSingleFarm && visibleFarms.length === 1 ? visibleFarms[0] : null;
  const farmId = visibleFarms.length ? ((validFarm || fallbackFarm || {})._id || '') : baseContext.farmId;
  const farmChanged = farmId !== (baseContext.farmId || '');
  const visibleUnits = filterVisibleUnits(options.units, farmId, allowedUnitIds);
  const validUnit = visibleUnits.find((item) => item._id === baseContext.unitId);
  const fallbackUnit = options.autoSelectSingleUnit && visibleUnits.length === 1 ? visibleUnits[0] : null;
  const unitId = !farmId
    ? ''
    : (visibleUnits.length ? ((validUnit || fallbackUnit || {})._id || '') : (farmChanged ? '' : (baseContext.unitId || '')));

  return {
    tenantId: baseContext.tenantId,
    farmId,
    unitId,
  };
}

function resolveFarmContext(session, farms = [], storedContext = readContext()) {
  return resolveScopedContext(session, storedContext, {
    farms,
    autoSelectSingleFarm: true,
  });
}

function resolveUnitContext(context, units = [], options = {}) {
  const currentContext = normalizeContextValue(context);
  const allowedUnitIds = normalizeIdList(options.allowedUnitIds);
  const visibleUnits = (Array.isArray(units) ? units : []).filter((item) => !currentContext.farmId || item.farmId === currentContext.farmId);
  const scopedUnits = allowedUnitIds.length
    ? visibleUnits.filter((item) => allowedUnitIds.includes(item._id))
    : visibleUnits;
  const candidateUnits = scopedUnits.length ? scopedUnits : visibleUnits;
  const validUnit = candidateUnits.find((item) => item._id === currentContext.unitId);
  const fallbackUnit = options.autoSelectSingleUnit === false ? null : (candidateUnits.length === 1 ? candidateUnits[0] : null);
  return {
    tenantId: currentContext.tenantId,
    farmId: currentContext.farmId,
    unitId: (validUnit || fallbackUnit || {})._id || '',
  };
}

function switchFarm(context, farmId) {
  const currentContext = normalizeContextValue(context);
  return {
    tenantId: currentContext.tenantId,
    farmId: String(farmId || '').trim(),
    unitId: currentContext.farmId === farmId ? currentContext.unitId : '',
  };
}

function applyIntentContext(context, intent = {}) {
  const currentContext = normalizeContextValue(context);
  const nextTenantId = String(intent.tenantId || currentContext.tenantId || '').trim();
  const nextFarmId = String(intent.farmId || currentContext.farmId || '').trim();
  const nextUnitId = String(intent.unitId || '').trim();
  const farmChanged = nextFarmId && nextFarmId !== String(currentContext.farmId || '').trim();

  return {
    tenantId: nextTenantId,
    farmId: nextFarmId,
    unitId: nextUnitId || (farmChanged ? '' : currentContext.unitId),
  };
}

function resolveIntentContext(session, context = {}, intent = {}, options = {}) {
  return resolveScopedContext(session, applyIntentContext(context, intent), options);
}

module.exports = {
  readContext,
  persistContext,
  resolveContext,
  resolveScopedContext,
  resolveFarmContext,
  resolveUnitContext,
  switchFarm,
  applyIntentContext,
  resolveIntentContext,
};





