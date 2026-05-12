// Generated from `cloudfunctions/_shared/session-core.js` by `node scripts/sync-session-core.js`.

const PLATFORM_ROLE_WEIGHT = {
  SUPER_ADMIN: 30,
  OPS: 20,
  VIEWER: 10,
};

function uniqueItems(items = []) {
  return Array.from(new Set(items.filter(Boolean)));
}

function uniqueById(items = []) {
  const map = {};
  items.forEach((item) => {
    if (item && item._id) {
      map[item._id] = item;
    }
  });
  return Object.values(map);
}

function sanitizeMembership(doc = {}) {
  return {
    _id: doc._id || '',
    tenantId: doc.tenantId || '',
    identityId: doc.identityId || doc.principalId || doc.openid || doc.userId || doc.customUserId || '',
    role: doc.role || '',
    status: doc.status || '',
    farmIds: Array.isArray(doc.farmIds) ? doc.farmIds : [],
    unitIds: Array.isArray(doc.unitIds) ? doc.unitIds : [],
    isDefault: !!doc.isDefault,
    displayName: doc.displayName || '',
    openid: doc.openid || '',
    userId: doc.userId || '',
    customUserId: doc.customUserId || '',
  };
}

function resolveIdentityFromContext(wxContext = {}, userInfo = {}) {
  const openId = userInfo.openId || wxContext.OPENID || '';
  const appId = userInfo.appId || wxContext.APPID || '';
  const unionId = wxContext.UNIONID || '';
  const uid = userInfo.uid || '';
  const customUserId = userInfo.customUserId || '';
  const principalId = openId || customUserId || uid;

  return {
    openId,
    appId,
    unionId,
    uid,
    customUserId,
    principalId,
    identityType: openId ? 'WECHAT' : (customUserId ? 'CUSTOM' : (uid ? 'CLOUDBASE' : '')),
  };
}

function buildMembershipQueries(identity = {}) {
  const pairs = uniqueItems([
    identity.openId && `openid:${identity.openId}`,
    identity.uid && `userId:${identity.uid}`,
    identity.customUserId && `customUserId:${identity.customUserId}`,
    identity.principalId && `openid:${identity.principalId}`,
    identity.principalId && `userId:${identity.principalId}`,
    identity.principalId && `customUserId:${identity.principalId}`,
  ]);

  return pairs.map((item) => {
    const [field, ...rest] = item.split(':');
    return { field, value: rest.join(':') };
  });
}

function sortMemberships(items = []) {
  return uniqueById(items).sort((left, right) => {
    const leftTime = new Date(left.updatedAt || left.createdAt || 0).getTime();
    const rightTime = new Date(right.updatedAt || right.createdAt || 0).getTime();
    return rightTime - leftTime;
  });
}

function buildPlatformAccess(profile = {}) {
  const role = String(profile.platformRole || '').trim().toUpperCase();
  const enabled = !!PLATFORM_ROLE_WEIGHT[role];
  return {
    enabled,
    role: enabled ? role : '',
    displayName: profile.platformDisplayName || profile.displayName || '',
    scope: enabled ? (profile.platformScope || 'ALL') : '',
  };
}

function buildUserProfilePayload(identity = {}, options = {}) {
  const payload = {
    identityId: identity.principalId || '',
    identityType: identity.identityType || '',
    openid: identity.openId || identity.principalId || '',
    appid: identity.appId || '',
    unionid: identity.unionId || '',
    userId: identity.uid || identity.principalId || '',
    customUserId: identity.customUserId || '',
    status: options.status || 'ACTIVE',
    lastLoginAt: options.lastLoginAt || '',
  };

  if (Object.prototype.hasOwnProperty.call(options, 'profileCode')) {
    payload.profileCode = options.profileCode || '';
  }
  if (Object.prototype.hasOwnProperty.call(options, 'currentTenantId')) {
    payload.currentTenantId = options.currentTenantId || '';
  }

  return payload;
}

async function resolveCurrentTenant(profile = {}, memberships = [], platformAccess = {}, loadTenantById) {
  const activeMemberships = memberships.filter((item) => item.status === 'ACTIVE');

  if (profile.currentTenantId) {
    const matched = activeMemberships.find((item) => item.tenantId === profile.currentTenantId);
    if (matched) {
      return matched.tenantId;
    }

    if (platformAccess && platformAccess.enabled && typeof loadTenantById === 'function') {
      const attachedTenant = await loadTenantById(profile.currentTenantId);
      if (attachedTenant && attachedTenant.status !== 'ARCHIVED') {
        return attachedTenant._id;
      }
    }
  }

  if (!activeMemberships.length) {
    return '';
  }

  const defaultMembership = activeMemberships.find((item) => item.isDefault);
  return (defaultMembership || activeMemberships[0]).tenantId;
}

function buildTenantMap(tenants = []) {
  return tenants.filter(Boolean).reduce((acc, item) => {
    acc[item._id] = {
      _id: item._id,
      tenantName: item.tenantName,
      tenantCode: item.tenantCode,
      logo: item.logo || '',
      status: item.status,
      ownerOpenid: item.ownerOpenid,
      defaultFarmId: item.defaultFarmId || '',
      primarySpeciesCode: item.primarySpeciesCode || '',
    };
    return acc;
  }, {});
}

function buildSessionEnvelope({ identity = {}, profile = {}, memberships = [], currentTenantId = '', tenants = [], platformAccess = {} } = {}) {
  const tenantList = tenants.filter(Boolean);
  const tenantMap = buildTenantMap(tenantList);
  const currentMembership = memberships.find((item) => item.tenantId === currentTenantId) || {};

  return {
    openid: identity.openId || identity.principalId || '',
    appid: identity.appId || '',
    unionid: identity.unionId || '',
    userId: identity.uid || identity.principalId || '',
    customUserId: identity.customUserId || '',
    principalId: identity.principalId || '',
    identityId: identity.principalId || '',
    identityType: identity.identityType || '',
    profileId: profile._id || '',
    userProfile: {
      _id: profile._id || '',
      profileCode: profile.profileCode || '',
      identityId: profile.identityId || identity.principalId || '',
      displayName: profile.displayName || '',
      avatarUrl: profile.avatarUrl || '',
      mobile: profile.mobile || '',
      currentTenantId,
      status: profile.status || '',
      identityType: profile.identityType || identity.identityType || '',
      openid: profile.openid || identity.openId || identity.principalId || '',
      userId: profile.userId || identity.uid || identity.principalId || '',
      customUserId: profile.customUserId || identity.customUserId || '',
    },
    memberships: memberships.map(sanitizeMembership),
    currentTenantId,
    currentMembership: sanitizeMembership(currentMembership),
    tenants: tenantMap,
    tenantMap,
    tenantList,
    platformAccess: platformAccess || { enabled: false, role: '', displayName: '', scope: '' },
    needsOnboarding: memberships.length === 0 && !(platformAccess && platformAccess.enabled),
  };
}

function toClientSession(session = {}) {
  const tenantList = Array.isArray(session.tenantList)
    ? session.tenantList.filter(Boolean)
    : Array.isArray(session.tenants)
      ? session.tenants.filter(Boolean)
      : [];
  const tenantMap = !Array.isArray(session.tenants) && session.tenants
    ? session.tenants
    : buildTenantMap(tenantList);
  const currentTenantId = session.currentTenantId || session?.userProfile?.currentTenantId || '';
  const memberships = Array.isArray(session.memberships) ? session.memberships.map(sanitizeMembership) : [];
  const currentMembership = sanitizeMembership(
    session.currentMembership
      || memberships.find((item) => item.tenantId === currentTenantId)
      || {},
  );

  return {
    openid: session.openid || session.principalId || '',
    appid: session.appid || '',
    unionid: session.unionid || '',
    userId: session.userId || '',
    customUserId: session.customUserId || '',
    principalId: session.principalId || session.identityId || '',
    identityId: session.identityId || session.principalId || '',
    identityType: session.identityType || session?.userProfile?.identityType || '',
    profileId: session.profileId || session?.userProfile?._id || '',
    userProfile: {
      _id: session?.userProfile?._id || '',
      profileCode: session?.userProfile?.profileCode || '',
      identityId: session?.userProfile?.identityId || session.identityId || session.principalId || '',
      displayName: session?.userProfile?.displayName || '',
      avatarUrl: session?.userProfile?.avatarUrl || '',
      mobile: session?.userProfile?.mobile || '',
      currentTenantId,
      status: session?.userProfile?.status || '',
      identityType: session?.userProfile?.identityType || session.identityType || '',
      openid: session?.userProfile?.openid || session.openid || '',
      userId: session?.userProfile?.userId || session.userId || '',
      customUserId: session?.userProfile?.customUserId || session.customUserId || '',
    },
    memberships,
    currentTenantId,
    currentMembership,
    tenants: tenantMap,
    tenantMap,
    tenantList,
    platformAccess: session.platformAccess || { enabled: false, role: '', displayName: '', scope: '' },
    needsOnboarding: !!session.needsOnboarding,
  };
}

module.exports = {
  PLATFORM_ROLE_WEIGHT,
  uniqueItems,
  uniqueById,
  sanitizeMembership,
  resolveIdentityFromContext,
  buildMembershipQueries,
  sortMemberships,
  buildPlatformAccess,
  buildUserProfilePayload,
  resolveCurrentTenant,
  buildTenantMap,
  buildSessionEnvelope,
  toClientSession,
};
