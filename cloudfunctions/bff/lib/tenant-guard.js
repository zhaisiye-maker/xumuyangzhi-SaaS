const { assert, normalizeArray } = require('./validator');

const ROLE_WEIGHT = {
  OWNER: 30,
  MANAGER: 20,
  TECHNICIAN: 10,
};

function hasRole(membership, minimumRole = 'TECHNICIAN') {
  if (!membership || !membership.role) {
    return false;
  }

  return (ROLE_WEIGHT[membership.role] || 0) >= (ROLE_WEIGHT[minimumRole] || 0);
}

function hasPlatformTenantAccess(session, tenantId) {
  const finalTenantId = tenantId || session.currentTenantId;
  return !!(session?.platformAccess?.enabled && finalTenantId && session.currentTenantId === finalTenantId);
}

function buildPlatformMembership(session, tenantId) {
  return {
    _id: `platform__${tenantId}`,
    tenantId,
    identityId: session?.identityId || session?.principalId || session?.openid || '',
    role: 'OWNER',
    status: 'ACTIVE',
    farmIds: [],
    unitIds: [],
    isDefault: false,
    displayName: session?.platformAccess?.displayName || session?.userProfile?.displayName || '平台运营',
    openid: session?.openid || '',
    userId: session?.userId || '',
    customUserId: session?.customUserId || '',
    accessMode: 'PLATFORM',
  };
}

function ensureMembership(session, tenantId) {
  const finalTenantId = tenantId || session.currentTenantId;
  const membership = (session.memberships || []).find(
    (item) => item.tenantId === finalTenantId && item.status === 'ACTIVE',
  );

  assert(membership, 'FORBIDDEN', '无权访问当前租户');
  return membership;
}

function ensureRole(session, minimumRole = 'TECHNICIAN', tenantId) {
  const membership = ensureMembership(session, tenantId);
  assert(hasRole(membership, minimumRole), 'FORBIDDEN', `需要 ${minimumRole} 权限`);
  return membership;
}

function ensureTenantReadAccess(session, minimumRole = 'TECHNICIAN', tenantId) {
  const finalTenantId = tenantId || session.currentTenantId;
  const membership = (session.memberships || []).find(
    (item) => item.tenantId === finalTenantId && item.status === 'ACTIVE',
  );

  if (membership && hasRole(membership, minimumRole)) {
    return membership;
  }

  if (hasPlatformTenantAccess(session, finalTenantId)) {
    return buildPlatformMembership(session, finalTenantId);
  }

  if (membership) {
    assert(false, 'FORBIDDEN', `需要 ${minimumRole} 权限`);
  }

  assert(false, 'FORBIDDEN', '无权访问当前租户');
}

function ensureFarmScope(membership, farmId) {
  if (!farmId) {
    return true;
  }

  const scopedFarmIds = normalizeArray(membership.farmIds);
  const visible = membership.role === 'OWNER' || scopedFarmIds.length === 0 || scopedFarmIds.includes(farmId);
  assert(visible, 'FORBIDDEN', '无权访问当前养殖场');
  return true;
}

function ensureUnitScope(membership, unitId) {
  if (!unitId) {
    return true;
  }

  const scopedUnitIds = normalizeArray(membership.unitIds);
  const visible = membership.role === 'OWNER' || scopedUnitIds.length === 0 || scopedUnitIds.includes(unitId);
  assert(visible, 'FORBIDDEN', '无权访问当前养殖单元');
  return true;
}

module.exports = {
  ROLE_WEIGHT,
  hasRole,
  hasPlatformTenantAccess,
  ensureMembership,
  ensureRole,
  ensureTenantReadAccess,
  ensureFarmScope,
  ensureUnitScope,
};

