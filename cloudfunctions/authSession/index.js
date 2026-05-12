const tcb = require('@cloudbase/node-sdk');
const cloud = require('wx-server-sdk');
const {
  buildMembershipQueries,
  buildPlatformAccess,
  buildSessionEnvelope,
  buildUserProfilePayload,
  resolveCurrentTenant,
  resolveIdentityFromContext,
  sortMemberships,
  toClientSession,
} = require('./lib/session-core');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();
const app = tcb.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const auth = app.auth();

function nowIso() {
  return new Date().toISOString();
}

function buildId(...parts) {
  return parts.filter(Boolean).join('__');
}

function uniqueCode(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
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

  return resolveIdentityFromContext(wxContext, userInfo);
}

async function listMemberships(identity) {
  if (!identity.principalId) {
    return [];
  }

  const groups = await Promise.all(
    buildMembershipQueries(identity).map(async ({ field, value }) => {
      const items = [];
      let skip = 0;
      const batchSize = 100;

      while (true) {
        const result = await db.collection('tenant_memberships')
          .where({ [field]: value, status: 'ACTIVE' })
          .orderBy('updatedAt', 'desc')
          .skip(skip)
          .limit(batchSize)
          .get();
        const batch = result.data || [];
        items.push(...batch);
        if (batch.length < batchSize) {
          break;
        }
        skip += batch.length;
      }

      return items;
    }),
  );

  return sortMemberships(groups.flat());
}

async function ensureUserProfile(identity) {
  const docId = buildId('user', identity.principalId);
  const existing = await safeGet('user_profiles', docId);
  const payload = buildUserProfilePayload(identity, { lastLoginAt: nowIso() });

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
  const currentTenantId = await resolveCurrentTenant(
    profile,
    memberships,
    platformAccess,
    (tenantId) => safeGet('tenants', tenantId),
  );

  if (currentTenantId !== profile.currentTenantId) {
    await putDoc('user_profiles', profile._id, { currentTenantId, lastLoginAt: nowIso() }, true);
    profile.currentTenantId = currentTenantId;
  }

  const tenantIds = Array.from(new Set([...memberships.map((item) => item.tenantId), currentTenantId].filter(Boolean)));
  const tenants = await Promise.all(tenantIds.map((tenantId) => safeGet('tenants', tenantId)));
  const session = buildSessionEnvelope({
    identity,
    profile,
    memberships,
    currentTenantId,
    tenants,
    platformAccess,
  });

  return {
    success: true,
    code: 'OK',
    data: toClientSession(session),
  };
};
