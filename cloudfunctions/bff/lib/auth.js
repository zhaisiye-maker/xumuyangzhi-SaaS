const tcb = require('@cloudbase/node-sdk');
const {
  COLLECTIONS,
  cloud,
  buildId,
  listAllDocs,
  putDoc,
  safeGet,
  uniqueCode,
  nowIso,
} = require('./db');
const { assert } = require('./validator');
const {
  buildMembershipQueries,
  buildPlatformAccess,
  buildSessionEnvelope,
  buildUserProfilePayload,
  resolveCurrentTenant,
  resolveIdentityFromContext,
  sortMemberships,
  toClientSession,
} = require('./session-core');

const authApp = tcb.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const cloudbaseAuth = authApp.auth();

function resolveIdentity(wxContext = {}) {
  let userInfo = {};

  try {
    userInfo = cloudbaseAuth.getUserInfo() || {};
  } catch (error) {
    userInfo = {};
  }

  return resolveIdentityFromContext(wxContext, userInfo);
}

async function ensureUserProfile(identity) {
  const docId = buildId('user', identity.principalId);
  const existing = await safeGet(COLLECTIONS.userProfiles, docId);
  const payload = buildUserProfilePayload(identity, { lastLoginAt: nowIso() });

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

async function listActiveMemberships(identity) {
  if (!identity.principalId) {
    return [];
  }

  const groups = await Promise.all(
    buildMembershipQueries(identity).map(({ field, value }) => listAllDocs(
      COLLECTIONS.tenantMemberships,
      { [field]: value, status: 'ACTIVE' },
      { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 },
    )),
  );

  return sortMemberships(groups.flat());
}

async function buildSession(wxContext) {
  const identity = resolveIdentity(wxContext);
  assert(identity.principalId, 'UNAUTHORIZED', '未获取到云开发身份');

  const profile = await ensureUserProfile(identity);
  const platformAccess = buildPlatformAccess(profile);
  const memberships = await listActiveMemberships(identity);
  const currentTenantId = await resolveCurrentTenant(
    profile,
    memberships,
    platformAccess,
    (tenantId) => safeGet(COLLECTIONS.tenants, tenantId),
  );

  if (profile.currentTenantId !== currentTenantId) {
    await putDoc(COLLECTIONS.userProfiles, profile._id, {
      currentTenantId,
      lastLoginAt: nowIso(),
    });
    profile.currentTenantId = currentTenantId;
  }

  const tenantIds = Array.from(new Set([...memberships.map((item) => item.tenantId), currentTenantId].filter(Boolean)));
  const tenants = await Promise.all(tenantIds.map((tenantId) => safeGet(COLLECTIONS.tenants, tenantId)));

  return buildSessionEnvelope({
    identity,
    profile,
    memberships,
    currentTenantId,
    tenants,
    platformAccess,
  });
}

module.exports = {
  buildSession,
  toClientSession,
};
