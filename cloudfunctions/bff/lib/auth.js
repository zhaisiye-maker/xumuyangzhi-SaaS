const tcb = require('@cloudbase/node-sdk');
const {
  COLLECTIONS,
  cloud,
  buildId,
  listDocs,
  putDoc,
  safeGet,
  uniqueCode,
  nowIso,
} = require('./db');
const { assert } = require('./validator');

const authApp = tcb.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const cloudbaseAuth = authApp.auth();

const PLATFORM_ROLE_WEIGHT = {
  SUPER_ADMIN: 30,
  OPS: 20,
  VIEWER: 10,
};

function sanitizeMembership(doc = {}) {

  return {
    _id: doc._id || '',
    tenantId: doc.tenantId || '',
    role: doc.role || '',
    status: doc.status || '',
    farmIds: doc.farmIds || [],
    unitIds: doc.unitIds || [],
    isDefault: !!doc.isDefault,
    displayName: doc.displayName || '',
    openid: doc.openid || '',
    userId: doc.userId || '',
    customUserId: doc.customUserId || '',
  };
}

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

function resolveIdentity(wxContext = {}) {
  let userInfo = {};

  try {
    userInfo = cloudbaseAuth.getUserInfo() || {};
  } catch (error) {
    userInfo = {};
  }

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

function buildMembershipQueries(identity) {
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

async function ensureUserProfile(identity) {
  const docId = buildId('user', identity.principalId);
  const existing = await safeGet(COLLECTIONS.userProfiles, docId);
  const payload = {
    identityId: identity.principalId,
    identityType: identity.identityType,
    openid: identity.openId || identity.principalId,
    appid: identity.appId,
    unionid: identity.unionId,
    userId: identity.uid || identity.principalId,
    customUserId: identity.customUserId || '',
    status: 'ACTIVE',
    lastLoginAt: nowIso(),
  };

  if (!existing) {
    return putDoc(COLLECTIONS.userProfiles, docId, {
      ...payload,
      profileCode: uniqueCode('user'),
      currentTenantId: '',
    }, { merge: false });
  }

  return putDoc(COLLECTIONS.userProfiles, docId, {
    ...existing,
    ...payload,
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

async function listActiveMemberships(identity) {
  if (!identity.principalId) {
    return [];
  }


  const groups = await Promise.all(
    buildMembershipQueries(identity).map(({ field, value }) => listDocs(
      COLLECTIONS.tenantMemberships,
      { [field]: value, status: 'ACTIVE' },
      { orderByField: 'updatedAt', orderByDirection: 'desc', limit: 100 },
    )),
  );

  return uniqueById(groups.flat()).sort((left, right) => {
    const leftTime = new Date(left.updatedAt || left.createdAt || 0).getTime();
    const rightTime = new Date(right.updatedAt || right.createdAt || 0).getTime();
    return rightTime - leftTime;
  });
}

async function resolveCurrentTenant(profile, memberships, platformAccess) {
  const activeMemberships = memberships.filter((item) => item.status === 'ACTIVE');

  if (profile.currentTenantId) {
    const matched = activeMemberships.find((item) => item.tenantId === profile.currentTenantId);
    if (matched) {
      return matched.tenantId;
    }

    if (platformAccess?.enabled) {
      const attachedTenant = await safeGet(COLLECTIONS.tenants, profile.currentTenantId);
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


async function buildSession(wxContext) {
  const identity = resolveIdentity(wxContext);
  assert(identity.principalId, 'UNAUTHORIZED', '未获取到云开发身份');

  const profile = await ensureUserProfile(identity);
  const platformAccess = buildPlatformAccess(profile);
  const memberships = await listActiveMemberships(identity);
  const currentTenantId = await resolveCurrentTenant(profile, memberships, platformAccess);

  if (profile.currentTenantId !== currentTenantId) {
    await putDoc(COLLECTIONS.userProfiles, profile._id, {
      currentTenantId,
      lastLoginAt: nowIso(),
    });
    profile.currentTenantId = currentTenantId;
  }

  const tenantIds = uniqueItems([...memberships.map((item) => item.tenantId), currentTenantId]);
  const tenants = await Promise.all(
    tenantIds.map((tenantId) => safeGet(COLLECTIONS.tenants, tenantId)),
  );


  const tenantMap = tenants.filter(Boolean).reduce((acc, item) => {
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

  return {
    openid: identity.openId || identity.principalId,
    appid: identity.appId,
    unionid: identity.unionId,
    userId: identity.uid || identity.principalId,
    customUserId: identity.customUserId || '',
    principalId: identity.principalId,
    identityType: identity.identityType,
    profileId: profile._id,
    userProfile: {
      _id: profile._id,
      displayName: profile.displayName || '',
      avatarUrl: profile.avatarUrl || '',
      mobile: profile.mobile || '',
      currentTenantId,
      status: profile.status,
      identityType: identity.identityType,
      openid: identity.openId || identity.principalId,
      userId: identity.uid || identity.principalId,
      customUserId: identity.customUserId || '',
    },
    memberships: memberships.map(sanitizeMembership),
    currentTenantId,
    currentMembership: sanitizeMembership(
      memberships.find((item) => item.tenantId === currentTenantId) || {},
    ),
    tenants: tenantMap,
    tenantList: tenants.filter(Boolean),
    platformAccess,
    needsOnboarding: memberships.length === 0 && !platformAccess.enabled,
  };
}


module.exports = {
  buildSession,
};
