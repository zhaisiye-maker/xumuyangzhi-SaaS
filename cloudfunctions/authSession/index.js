const tcb = require('@cloudbase/node-sdk');
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();
const app = tcb.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const auth = app.auth();

const PLATFORM_ROLE_WEIGHT = {
  SUPER_ADMIN: 30,
  OPS: 20,
  VIEWER: 10,
};


function nowIso() {
  return new Date().toISOString();
}

function buildId(...parts) {
  return parts.filter(Boolean).join('__');
}

function uniqueCode(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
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

function sanitizeDocPayload(payload = {}) {
  const { _id, _openid, ...rest } = payload || {};
  return rest;
}

async function safeGet(collectionName, docId) {

  try {
    const result = await db.collection(collectionName).doc(docId).get();
    return result.data || null;
  } catch (error) {
    const message = `${(error && (error.errMsg || error.message)) || ''}`;
    if (/document.get:fail|document does not exist|not exists|404|不存在/i.test(message)) {
      return null;
    }
    throw error;
  }
}

async function putDoc(collectionName, docId, payload, merge = true) {
  const existing = await safeGet(collectionName, docId);
  const timestamp = nowIso();
  const sanitizedPayload = sanitizeDocPayload(payload);

  if (existing && merge) {
    await db.collection(collectionName).doc(docId).update({
      data: {
        ...sanitizedPayload,
        updatedAt: timestamp,
      },
    });
    return { ...existing, ...sanitizedPayload, _id: docId, updatedAt: timestamp };
  }

  const data = {
    ...sanitizedPayload,
    createdAt: existing && existing.createdAt ? existing.createdAt : timestamp,
    updatedAt: timestamp,
  };
  await db.collection(collectionName).doc(docId).set({ data });
  return { _id: docId, ...data };
}


function resolveIdentity() {
  const wxContext = cloud.getWXContext();
  let userInfo = {};

  try {
    userInfo = auth.getUserInfo() || {};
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

async function listMemberships(identity) {
  if (!identity.principalId) {
    return [];
  }

  const groups = await Promise.all(
    buildMembershipQueries(identity).map(async ({ field, value }) => {
      const result = await db.collection('tenant_memberships')
        .where({ [field]: value, status: 'ACTIVE' })
        .orderBy('updatedAt', 'desc')
        .limit(100)
        .get();
      return result.data || [];
    }),
  );

  return uniqueById(groups.flat()).sort((left, right) => {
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

async function ensureUserProfile(identity) {
  const docId = buildId('user', identity.principalId);
  const existing = await safeGet('user_profiles', docId);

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
    return putDoc('user_profiles', docId, {
      ...payload,
      profileCode: uniqueCode('user'),
      currentTenantId: '',
    }, false);
  }

  return putDoc('user_profiles', docId, {
    ...existing,
    ...payload,
  }, true);
}

async function resolveCurrentTenant(profile, memberships, platformAccess) {
  if (profile.currentTenantId) {
    const matched = memberships.find((item) => item.tenantId === profile.currentTenantId);
    if (matched) {
      return matched.tenantId;
    }

    if (platformAccess?.enabled) {
      const attachedTenant = await safeGet('tenants', profile.currentTenantId);
      if (attachedTenant && attachedTenant.status !== 'ARCHIVED') {
        return attachedTenant._id;
      }
    }
  }

  if (!memberships.length) {
    return '';
  }

  const defaultMembership = memberships.find((item) => item.isDefault);
  return (defaultMembership || memberships[0]).tenantId;
}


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

exports.main = async () => {
  const identity = resolveIdentity();

  if (!identity.principalId) {
    return {
      success: false,
      code: 'UNAUTHORIZED',
      message: '未获取到云开发身份',
    };
  }

  const profile = await ensureUserProfile(identity);
  const platformAccess = buildPlatformAccess(profile);
  const memberships = await listMemberships(identity);
  const currentTenantId = await resolveCurrentTenant(profile, memberships, platformAccess);

  if (currentTenantId !== profile.currentTenantId) {
    await putDoc('user_profiles', profile._id, { currentTenantId, lastLoginAt: nowIso() }, true);
    profile.currentTenantId = currentTenantId;
  }

  const tenants = await Promise.all(
    uniqueItems([...memberships.map((item) => item.tenantId), currentTenantId]).map((tenantId) => safeGet('tenants', tenantId)),
  );


  const tenantMap = tenants.filter(Boolean).reduce((acc, item) => {
    acc[item._id] = item;
    return acc;
  }, {});

  const currentMembership = memberships.find((item) => item.tenantId === currentTenantId) || {};

  return {
    success: true,
    code: 'OK',
    data: {
      openid: identity.openId || identity.principalId,
      appid: identity.appId,
      unionid: identity.unionId,
      userId: identity.uid || identity.principalId,
      customUserId: identity.customUserId || '',
      principalId: identity.principalId,
      identityType: identity.identityType,
      userProfile: {
        _id: profile._id,
        displayName: profile.displayName || '',
        avatarUrl: profile.avatarUrl || '',
        mobile: profile.mobile || '',
        currentTenantId,
        identityType: identity.identityType,
        openid: identity.openId || identity.principalId,
        userId: identity.uid || identity.principalId,
        customUserId: identity.customUserId || '',
      },
      memberships: memberships.map(sanitizeMembership),
      tenants: tenants.filter(Boolean),
      tenantMap,
      currentTenantId,
      currentMembership: sanitizeMembership(currentMembership),
      platformAccess,
      needsOnboarding: memberships.length === 0 && !platformAccess.enabled,
    },
  };
};

