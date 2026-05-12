const { COLLECTIONS, addDoc, buildId, countDocs, listAllDocs, listDocs, putDoc, safeGet, updateDoc, uniqueCode } = require('../lib/db');
const { ensureFarmScope, ensureMembership, ensureRole, ensureTenantReadAccess, hasRole } = require('../lib/tenant-guard');

const { assert, normalizeArray, normalizeRole, pickPagination, pickSort, requireFields, sanitizeText } = require('../lib/validator');


function resolveVisibleRoles(role) {
  if (hasRole({ role }, 'OWNER')) {
    return ['ALL', 'OWNER', 'MANAGER', 'TECHNICIAN'];
  }
  if (hasRole({ role }, 'MANAGER')) {
    return ['ALL', 'MANAGER', 'TECHNICIAN'];
  }
  return ['ALL', 'TECHNICIAN'];
}

function mergeTaskItems(groups = []) {
  const map = {};
  groups.flat().forEach((item) => {
    map[item._id] = item;
  });

  return Object.values(map).sort((left, right) => {
    const leftTime = new Date(left.dueAt || left.updatedAt || left.createdAt || 0).getTime();
    const rightTime = new Date(right.dueAt || right.updatedAt || right.createdAt || 0).getTime();
    return leftTime - rightTime;
  });
}

function resolveMemberIdentity(payload = {}) {
  return sanitizeText(
    payload.identityId || payload.openid || payload.userId || payload.customUserId,
  );
}

function uniqueIdentityItems(items = []) {
  return Array.from(new Set(items.map((item) => sanitizeText(item)).filter(Boolean)));
}

function listIdentityCandidates(source = {}) {
  const rawDocId = sanitizeText(source._id);
  const docIdentity = rawDocId ? rawDocId.split('__').filter(Boolean).pop() : '';
  return uniqueIdentityItems([
    source.identityId,
    source.openid,
    source.userId,
    source.customUserId,
    resolveMemberIdentity(source),
    docIdentity,
  ]);
}

function isSelfIdentity(session = {}, payload = {}) {
  const sessionIdentities = new Set(uniqueIdentityItems([
    session.identityId,
    session.principalId,
    session.openid,
    session.userId,
    session.customUserId,
  ]));
  return listIdentityCandidates(payload).some((item) => sessionIdentities.has(item));
}

function getProfileDocId(session = {}) {
  return session.profileId || buildId('user', session.identityId || session.principalId || session.openid);
}

function matchesUserKeyword(profile = {}, keyword = '') {
  const normalizedKeyword = sanitizeText(keyword).toLowerCase();
  if (!normalizedKeyword) {
    return true;
  }

  return [
    profile.displayName,
    profile.mobile,
    profile.profileCode,
    profile.identityId,
    profile.openid,
    profile.userId,
    profile.customUserId,
  ].some((item) => sanitizeText(item).toLowerCase().includes(normalizedKeyword));
}

function sanitizeMemberRecord(doc = {}) {
  return {
    _id: doc._id || '',
    tenantId: doc.tenantId || '',
    identityId: doc.identityId || resolveMemberIdentity(doc),
    openid: doc.openid || '',
    userId: doc.userId || '',
    customUserId: doc.customUserId || '',
    role: doc.role || '',
    status: doc.status || '',
    displayName: doc.displayName || '',
    farmIds: doc.farmIds || [],
    unitIds: doc.unitIds || [],
    isDefault: !!doc.isDefault,
    joinedAt: doc.joinedAt || '',
    createdAt: doc.createdAt || '',
    updatedAt: doc.updatedAt || '',
  };
}

function buildMembershipIndex(items = []) {
  return items.reduce((result, item) => {
    listIdentityCandidates(item).forEach((identity) => {
      if (!result[identity]) {
        result[identity] = item;
      }
    });
    return result;
  }, {});
}

function sanitizeUserProfile(doc = {}, membership = null) {
  return {
    _id: doc._id || '',
    profileId: doc._id || '',
    profileCode: doc.profileCode || '',
    identityId: doc.identityId || '',
    identityType: doc.identityType || '',
    displayName: doc.displayName || (membership && membership.displayName) || '',
    avatarUrl: doc.avatarUrl || '',
    mobile: doc.mobile || '',
    openid: doc.openid || '',
    userId: doc.userId || '',
    customUserId: doc.customUserId || '',
    currentTenantId: doc.currentTenantId || '',
    membership: membership ? sanitizeMemberRecord(membership) : null,
    createdAt: doc.createdAt || '',
    updatedAt: doc.updatedAt || '',
  };
}

async function countActiveOwners(tenantId) {
  return countDocs(COLLECTIONS.tenantMemberships, {
    tenantId,
    role: 'OWNER',
    status: 'ACTIVE',
  });
}

function buildAuditActor(session = {}) {
  return {
    principalId: session.principalId || '',
    openid: session.openid || '',
    userId: session.userId || '',
    customUserId: session.customUserId || '',
    displayName: session?.userProfile?.displayName || session?.platformAccess?.displayName || '',
    platformRole: session?.platformAccess?.role || '',
  };
}

function buildAuditTarget(member = {}) {
  return {
    identityId: member.identityId || resolveMemberIdentity(member),
    displayName: member.displayName || '',
    role: member.role || '',
    status: member.status || '',
    farmIds: member.farmIds || [],
    unitIds: member.unitIds || [],
  };
}

function sanitizeAuditLogRecord(doc = {}) {
  return {
    _id: doc._id || '',
    tenantId: doc.tenantId || '',
    action: doc.action || '',
    summary: doc.summary || '',
    actor: doc.actor || {},
    target: doc.target || {},
    details: doc.details || {},
    createdAt: doc.createdAt || '',
    updatedAt: doc.updatedAt || '',
  };
}

function sanitizeTenantSnapshot(tenant = {}) {
  return {
    _id: tenant._id || '',
    tenantCode: tenant.tenantCode || '',
    tenantName: tenant.tenantName || '',
    status: tenant.status || '',
    primarySpeciesCode: tenant.primarySpeciesCode || '',
    defaultFarmId: tenant.defaultFarmId || '',
    createdAt: tenant.createdAt || '',
    updatedAt: tenant.updatedAt || '',
  };
}

async function listTenantAuditLogItems(tenantId, limit = 20) {
  const finalLimit = Math.max(1, Math.min(Number(limit) || 20, 50));
  const items = await listDocs(
    COLLECTIONS.tenantAuditLogs,
    { tenantId },
    { orderByField: 'createdAt', orderByDirection: 'desc', limit: finalLimit },
  );

  return items.map(sanitizeAuditLogRecord);
}

function summarizeGovernanceStats(memberships = []) {
  const sanitizedMemberships = memberships.map(sanitizeMemberRecord);
  const activeMemberships = sanitizedMemberships.filter((item) => item.status === 'ACTIVE');
  const unrestrictedMembers = activeMemberships.filter(
    (item) => item.role !== 'OWNER' && !normalizeArray(item.farmIds).length && !normalizeArray(item.unitIds).length,
  );
  const scopedMembers = activeMemberships.filter(
    (item) => normalizeArray(item.farmIds).length || normalizeArray(item.unitIds).length,
  );

  return {
    activeMemberCount: activeMemberships.length,
    inactiveMemberCount: sanitizedMemberships.filter((item) => item.status === 'INACTIVE').length,
    ownerCount: activeMemberships.filter((item) => item.role === 'OWNER').length,
    managerCount: activeMemberships.filter((item) => item.role === 'MANAGER').length,
    technicianCount: activeMemberships.filter((item) => item.role === 'TECHNICIAN').length,
    scopedMemberCount: scopedMembers.length,
    unrestrictedMemberCount: unrestrictedMembers.length,
  };
}

function buildGovernanceRiskFlags(stats = {}, latestAudit = null) {
  const flags = [];

  if (!stats.ownerCount) {
    flags.push({ code: 'NO_ACTIVE_OWNER', label: '缺少启用中的 OWNER', tone: 'danger' });
  }
  if ((stats.ownerCount || 0) > 2) {
    flags.push({ code: 'TOO_MANY_OWNERS', label: 'OWNER 数量偏多', tone: 'warn' });
  }
  if ((stats.unrestrictedMemberCount || 0) > 0) {
    flags.push({
      code: 'UNSCOPED_ACCESS',
      label: `${stats.unrestrictedMemberCount} 名非 OWNER 未限制范围`,
      tone: 'warn',
    });
  }
  if (!latestAudit?.createdAt) {
    flags.push({ code: 'NO_AUDIT_HISTORY', label: '暂无权限审计记录', tone: 'muted' });
  }

  return flags;
}

async function appendTenantAuditLog({ tenantId, session, action, summary, member, details = {} }) {
  if (!tenantId || !action) {
    return null;
  }

  return addDoc(COLLECTIONS.tenantAuditLogs, {
    tenantId,
    action,
    summary: sanitizeText(summary),
    actor: buildAuditActor(session),
    target: buildAuditTarget(member),
    details,
    createdBy: session.principalId || session.openid || 'system',
    createdAt: new Date().toISOString(),
  });
}

const PLATFORM_ROLE_WEIGHT = {
  SUPER_ADMIN: 30,
  OPS: 20,
  VIEWER: 10,
};

function hasPlatformRole(session, minimumRole = 'VIEWER') {
  const role = sanitizeText(session?.platformAccess?.role).toUpperCase();
  return (PLATFORM_ROLE_WEIGHT[role] || 0) >= (PLATFORM_ROLE_WEIGHT[minimumRole] || 0);
}

function ensurePlatformRole(session, minimumRole = 'VIEWER') {
  assert(hasPlatformRole(session, minimumRole), 'FORBIDDEN', '需要平台运营权限');
  return session.platformAccess;
}

async function createTenant({ session, payload }) {

  requireFields(payload, ['tenantName']);

  const tenantId = buildId('tenant', uniqueCode('tenant'));
  const membershipIdentity = session.principalId || session.openid;
  const membershipId = buildId('membership', tenantId, membershipIdentity);
  const now = new Date().toISOString();

  const tenant = await putDoc(COLLECTIONS.tenants, tenantId, {
    tenantCode: payload.tenantCode || uniqueCode('tenant'),
    tenantName: sanitizeText(payload.tenantName),
    logo: sanitizeText(payload.logo),
    ownerOpenid: session.openid,
    status: 'ACTIVE',
    primarySpeciesCode: sanitizeText(payload.primarySpeciesCode),
    businessParams: payload.businessParams || {},
    alertThresholds: payload.alertThresholds || {},
    defaultFarmId: '',
    createdBy: session.openid,
    createdAt: now,
    updatedAt: now,
  }, { merge: false });

  await putDoc(COLLECTIONS.tenantMemberships, membershipId, {
    tenantId,
    identityId: membershipIdentity,
    openid: session.openid,
    userId: session.userId || session.openid,
    customUserId: session.customUserId || '',
    role: 'OWNER',
    status: 'ACTIVE',
    displayName: sanitizeText(payload.displayName),
    farmIds: [],
    unitIds: [],
    isDefault: true,
    joinedAt: now,
  }, { merge: false });

  const userProfilePatch = {
    currentTenantId: tenantId,
  };
  if (payload.displayName !== undefined) {
    userProfilePatch.displayName = sanitizeText(payload.displayName);
  }

  await updateDoc(COLLECTIONS.userProfiles, getProfileDocId(session), userProfilePatch);


  return { tenant };
}

async function listTenants({ session }) {
  const memberships = session.memberships || [];
  const tenants = await Promise.all(
    memberships.map((membership) => safeGet(COLLECTIONS.tenants, membership.tenantId)),
  );

  return {
    items: memberships.map((membership, index) => ({
      membership,
      tenant: tenants[index],
    })),
  };
}

async function switchTenant({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const tenant = await safeGet(COLLECTIONS.tenants, payload.tenantId);
  assert(tenant && tenant.status !== 'ARCHIVED', 'NOT_FOUND', '租户不存在');

  if (!hasPlatformRole(session, 'VIEWER')) {
    ensureMembership(session, payload.tenantId);
  }

  await updateDoc(COLLECTIONS.userProfiles, session.profileId || buildId('user', session.openid), {
    currentTenantId: tenant._id,
  });

  return {
    currentTenantId: tenant._id,
    tenant,
  };
}


async function getTenantProfile({ session, payload }) {
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  const tenant = await safeGet(COLLECTIONS.tenants, membership.tenantId);
  assert(tenant, 'NOT_FOUND', '租户不存在');

  const farmCount = await countDocs(COLLECTIONS.farms, { tenantId: membership.tenantId, status: 'ACTIVE' });
  const unitCount = await countDocs(COLLECTIONS.breedingUnits, { tenantId: membership.tenantId, status: 'ACTIVE' });

  return {
    tenant,
    membership,
    summary: {
      farmCount,
      unitCount,
    },
  };
}


async function updateTenantProfile({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'OWNER', payload.tenantId);

  const patch = {};
  ['tenantName', 'logo', 'primarySpeciesCode'].forEach((field) => {
    if (payload[field] !== undefined) {
      patch[field] = sanitizeText(payload[field]);
    }
  });

  if (payload.businessParams) {
    patch.businessParams = payload.businessParams;
  }

  if (payload.alertThresholds) {
    patch.alertThresholds = payload.alertThresholds;
  }

  await updateDoc(COLLECTIONS.tenants, payload.tenantId, patch);
  const tenant = await safeGet(COLLECTIONS.tenants, payload.tenantId);
  return { tenant };
}

async function searchUsers({ session, payload = {} }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'OWNER', payload.tenantId);

  const keyword = sanitizeText(payload.keyword);
  const limit = Math.max(1, Math.min(Number(payload.limit) || 12, 50));
  const excludeJoined = payload.excludeJoined !== false;

  const [profiles, memberships] = await Promise.all([
    listAllDocs(COLLECTIONS.userProfiles, { status: 'ACTIVE' }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
    listAllDocs(COLLECTIONS.tenantMemberships, { tenantId: payload.tenantId }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
  ]);

  const membershipIndex = buildMembershipIndex(memberships);
  const items = profiles
    .filter((profile) => matchesUserKeyword(profile, keyword))
    .map((profile) => {
      const membership = listIdentityCandidates(profile)
        .map((identity) => membershipIndex[identity])
        .find(Boolean) || null;
      return sanitizeUserProfile(profile, membership);
    })
    .filter((profile) => !excludeJoined || !profile.membership || profile.membership.status !== 'ACTIVE')
    .slice(0, limit);

  return { items, keyword };
}

async function updateMyProfile({ session, payload = {} }) {
  const patch = {};
  ['displayName', 'mobile', 'avatarUrl'].forEach((field) => {
    if (payload[field] !== undefined) {
      patch[field] = sanitizeText(payload[field]);
    }
  });
  assert(Object.keys(patch).length > 0, 'BAD_REQUEST', '至少提交一个用户资料字段');

  await updateDoc(COLLECTIONS.userProfiles, getProfileDocId(session), patch);
  const profile = await safeGet(COLLECTIONS.userProfiles, getProfileDocId(session));

  return {
    userProfile: sanitizeUserProfile(profile),
  };
}

async function listTenantAuditLogs({ session, payload = {} }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureTenantReadAccess(session, 'MANAGER', payload.tenantId);
  const items = await listTenantAuditLogItems(membership.tenantId, payload.limit);

  return { items };
}

async function getPlatformTenantAuditLogs({ session, payload = {} }) {
  requireFields(payload, ['tenantId']);
  ensurePlatformRole(session, 'VIEWER');

  const tenant = await safeGet(COLLECTIONS.tenants, payload.tenantId);
  assert(tenant, 'NOT_FOUND', '租户不存在');

  return {
    tenant: sanitizeTenantSnapshot(tenant),
    items: await listTenantAuditLogItems(payload.tenantId, payload.limit || 12),
  };
}

async function listMembers({ session, payload }) {
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  const items = await listAllDocs(
    COLLECTIONS.tenantMemberships,
    { tenantId: membership.tenantId },
    { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 },
  );


  return { items: items.map(sanitizeMemberRecord) };
}

async function upsertMember({ session, payload }) {
  requireFields(payload, ['tenantId', 'role']);
  ensureRole(session, 'OWNER', payload.tenantId);

  const memberIdentity = resolveMemberIdentity(payload);
  assert(memberIdentity, 'BAD_REQUEST', '缺少必要参数: identityId');

  const memberRole = normalizeRole(payload.role);
  const docId = buildId('membership', payload.tenantId, memberIdentity);
  const existing = await safeGet(COLLECTIONS.tenantMemberships, docId);
  const nextFarmIds = normalizeArray(payload.farmIds);
  const nextUnitIds = normalizeArray(payload.unitIds);
  const nextStatus = sanitizeText(payload.status || existing?.status || 'ACTIVE').toUpperCase();
  const editingSelf = isSelfIdentity(session, { ...payload, ...existing, identityId: memberIdentity });
  assert(['ACTIVE', 'INACTIVE'].includes(nextStatus), 'BAD_REQUEST', `非法成员状态: ${payload.status}`);

  if (editingSelf) {
    assert(nextStatus === 'ACTIVE', 'BAD_REQUEST', '不能停用自己');
    assert(memberRole === 'OWNER', 'BAD_REQUEST', '不能把自己的 OWNER 权限降级');
  }

  if (existing?.role === 'OWNER' && existing?.status === 'ACTIVE' && (memberRole !== 'OWNER' || nextStatus !== 'ACTIVE')) {
    const ownerCount = await countActiveOwners(payload.tenantId);
    assert(ownerCount > 1, 'BAD_REQUEST', '至少保留一个启用中的 OWNER');
  }

  const member = await putDoc(COLLECTIONS.tenantMemberships, docId, {
    tenantId: payload.tenantId,
    identityId: memberIdentity,
    openid: sanitizeText(payload.openid, existing?.openid || ''),
    userId: sanitizeText(payload.userId, existing?.userId || ''),
    customUserId: sanitizeText(payload.customUserId, existing?.customUserId || ''),
    role: memberRole,
    status: nextStatus,
    displayName: sanitizeText(payload.displayName, existing?.displayName || ''),
    farmIds: nextFarmIds,
    unitIds: nextUnitIds,
    isDefault: payload.isDefault === undefined ? !!(existing && existing.isDefault) : !!payload.isDefault,
    joinedAt: existing && existing.joinedAt ? existing.joinedAt : new Date().toISOString(),
  }, { merge: true });

  const sanitizedExisting = existing ? sanitizeMemberRecord(existing) : null;
  const sanitizedMember = sanitizeMemberRecord(member);
  const auditAction = !existing
    ? 'MEMBER_ADDED'
    : existing.status === 'INACTIVE' && nextStatus === 'ACTIVE'
      ? 'MEMBER_RESTORED'
      : 'MEMBER_UPDATED';
  const auditSummary = auditAction === 'MEMBER_ADDED'
    ? `新增成员 ${sanitizedMember.displayName || sanitizedMember.identityId}`
    : auditAction === 'MEMBER_RESTORED'
      ? `恢复成员 ${sanitizedMember.displayName || sanitizedMember.identityId}`
      : `更新成员 ${sanitizedMember.displayName || sanitizedMember.identityId} 的权限`;

  await appendTenantAuditLog({
    tenantId: payload.tenantId,
    session,
    action: auditAction,
    summary: auditSummary,
    member: sanitizedMember,
    details: {
      previous: sanitizedExisting,
      current: sanitizedMember,
    },
  });

  return { member: sanitizedMember };
}

async function removeMember({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'OWNER', payload.tenantId);

  const memberIdentity = resolveMemberIdentity(payload);
  assert(memberIdentity, 'BAD_REQUEST', '缺少必要参数: identityId');
  assert(!isSelfIdentity(session, payload), 'BAD_REQUEST', '不能移除自己');

  const docId = buildId('membership', payload.tenantId, memberIdentity);
  const existing = await safeGet(COLLECTIONS.tenantMemberships, docId);
  assert(existing, 'NOT_FOUND', '成员不存在');

  if (existing.role === 'OWNER' && existing.status === 'ACTIVE') {
    const ownerCount = await countActiveOwners(payload.tenantId);
    assert(ownerCount > 1, 'BAD_REQUEST', '至少保留一个启用中的 OWNER');
  }

  await updateDoc(COLLECTIONS.tenantMemberships, docId, {
    status: 'INACTIVE',
  });

  await appendTenantAuditLog({
    tenantId: payload.tenantId,
    session,
    action: 'MEMBER_DEACTIVATED',
    summary: `停用成员 ${existing.displayName || existing.identityId || memberIdentity}`,
    member: {
      ...existing,
      status: 'INACTIVE',
    },
    details: {
      previous: sanitizeMemberRecord(existing),
      current: sanitizeMemberRecord({
        ...existing,
        status: 'INACTIVE',
      }),
    },
  });

  return { success: true };
}

async function listMyTasks({ session, payload }) {
  const tenantId = payload.tenantId || session.currentTenantId;
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', tenantId);
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }


  const statusCandidates = normalizeArray(payload.status).length
    ? normalizeArray(payload.status).map((item) => sanitizeText(item).toUpperCase())
    : ['OPEN', 'IN_PROGRESS'];
  const visibleRoles = resolveVisibleRoles(membership.role);
  const wherePatch = payload.farmId ? { farmId: payload.farmId } : {};
  const queryOptions = { orderByField: 'dueAt', orderByDirection: 'asc', batchSize: 100 };

  const taskByAssignee = await Promise.all(
    statusCandidates.map((status) => listAllDocs(
      COLLECTIONS.tasks,
      { tenantId, assigneeOpenid: session.openid, status, ...wherePatch },
      queryOptions,
    )),
  );

  const taskByRole = await Promise.all(
    visibleRoles.flatMap((role) => statusCandidates.map((status) => listAllDocs(
      COLLECTIONS.tasks,
      { tenantId, role, status, ...wherePatch },
      queryOptions,
    ))),
  );

  const pagination = pickPagination(payload);
  return {
    items: mergeTaskItems([...taskByAssignee, ...taskByRole]).slice(pagination.skip, pagination.skip + pagination.limit),
  };
}

async function updateMyTaskStatus({ session, payload }) {
  requireFields(payload, ['taskId', 'status']);
  const task = await safeGet(COLLECTIONS.tasks, payload.taskId);
  assert(task, 'NOT_FOUND', '任务不存在');

  const membership = ensureMembership(session, task.tenantId);
  if (task.farmId) {
    ensureFarmScope(membership, task.farmId);
  }

  const nextStatus = sanitizeText(payload.status).toUpperCase();
  const patch = {
    status: nextStatus,
    latestActionBy: session.openid,
    latestActionNote: sanitizeText(payload.note),
  };

  if (['DONE', 'CLOSED'].includes(nextStatus)) {
    patch.completedAt = new Date().toISOString();
  }
  if (nextStatus === 'OPEN') {
    patch.completedAt = '';
  }

  await updateDoc(COLLECTIONS.tasks, payload.taskId, patch);

  if (task.source === 'ALERT' && task.alertId && ['DONE', 'CLOSED'].includes(nextStatus)) {
    const alert = await safeGet(COLLECTIONS.alerts, task.alertId);
    if (alert && alert.status !== 'CLOSED') {
      await updateDoc(COLLECTIONS.alerts, task.alertId, {
        status: 'CLOSED',
        latestActionBy: session.openid,
        latestActionNote: sanitizeText(payload.note, '任务已处理完成，自动闭环预警'),
        closedAt: new Date().toISOString(),
      });
    }
  }

  return {
    task: await safeGet(COLLECTIONS.tasks, payload.taskId),
    alert: task.alertId ? await safeGet(COLLECTIONS.alerts, task.alertId) : null,
  };
}

async function buildTenantOverviewItem(tenant) {
  const [farmCount, memberCount, openAlertCount, openTaskCount, profitSnapshots, ownerMemberships] = await Promise.all([
    countDocs(COLLECTIONS.farms, { tenantId: tenant._id, status: 'ACTIVE' }),
    countDocs(COLLECTIONS.tenantMemberships, { tenantId: tenant._id, status: 'ACTIVE' }),
    countDocs(COLLECTIONS.alerts, { tenantId: tenant._id, status: 'OPEN' }),
    countDocs(COLLECTIONS.tasks, { tenantId: tenant._id, status: 'OPEN' }),
    listDocs(COLLECTIONS.profitSnapshots, { tenantId: tenant._id }, { orderByField: 'snapshotDate', orderByDirection: 'desc', limit: 1 }),
    listDocs(COLLECTIONS.tenantMemberships, { tenantId: tenant._id, role: 'OWNER', status: 'ACTIVE' }, { orderByField: 'updatedAt', orderByDirection: 'desc', limit: 1 }),
  ]);

  const latestProfit = profitSnapshots[0] || null;
  const ownerMembership = ownerMemberships[0] || null;

  return {
    tenant: sanitizeTenantSnapshot(tenant),
    owner: ownerMembership
      ? {
        displayName: ownerMembership.displayName || '',
        identityId: ownerMembership.identityId || ownerMembership.openid || ownerMembership.userId || '',
        openid: ownerMembership.openid || '',
        userId: ownerMembership.userId || '',
      }
      : null,
    stats: {
      farmCount,
      memberCount,
      openAlertCount,
      openTaskCount,
      latestProfit: latestProfit
        ? {
          snapshotDate: latestProfit.snapshotDate || '',
          estimatedProfit: Number(latestProfit.estimatedProfit) || 0,
        }
        : null,
    },
  };
}

async function buildTenantGovernanceItem(tenant) {
  const [memberships, auditLogs] = await Promise.all([
    listAllDocs(COLLECTIONS.tenantMemberships, { tenantId: tenant._id }, { orderByField: 'updatedAt', orderByDirection: 'desc', batchSize: 100 }),
    listTenantAuditLogItems(tenant._id, 5),
  ]);

  const latestAudit = auditLogs[0] || null;
  const stats = summarizeGovernanceStats(memberships);

  return {
    tenant: sanitizeTenantSnapshot(tenant),
    stats: {
      ...stats,
      latestAuditAt: latestAudit?.createdAt || '',
      latestAuditAction: latestAudit?.action || '',
    },
    latestAudit,
    riskFlags: buildGovernanceRiskFlags(stats, latestAudit),
  };
}

async function getPlatformOverview({ session, payload = {} }) {
  const operator = ensurePlatformRole(session, 'VIEWER');
  const filters = {};
  const status = sanitizeText(payload.status).toUpperCase();
  if (status) {
    filters.status = status;
  }

  const [totalTenants, totalFarms, totalMembers, totalOpenAlerts, totalOpenTasks, tenants] = await Promise.all([
    countDocs(COLLECTIONS.tenants, filters),
    countDocs(COLLECTIONS.farms, { status: 'ACTIVE' }),
    countDocs(COLLECTIONS.tenantMemberships, { status: 'ACTIVE' }),
    countDocs(COLLECTIONS.alerts, { status: 'OPEN' }),
    countDocs(COLLECTIONS.tasks, { status: 'OPEN' }),
    listDocs(COLLECTIONS.tenants, filters, {
      ...pickPagination(payload),
      ...pickSort(payload, 'updatedAt', 'desc'),
    }),
  ]);

  const items = await Promise.all(tenants.map((tenant) => buildTenantOverviewItem(tenant)));

  return {
    operator,
    overview: {
      totalTenants,
      totalFarms,
      totalMembers,
      totalOpenAlerts,
      totalOpenTasks,
    },
    items,
  };
}

async function getPlatformGovernance({ session, payload = {} }) {
  const operator = ensurePlatformRole(session, 'VIEWER');
  const filters = {};
  const status = sanitizeText(payload.status).toUpperCase();
  if (status) {
    filters.status = status;
  }

  const tenants = await listDocs(COLLECTIONS.tenants, filters, {
    ...pickPagination(payload),
    ...pickSort(payload, 'updatedAt', 'desc'),
  });
  const items = await Promise.all(tenants.map((tenant) => buildTenantGovernanceItem(tenant)));

  return {
    operator,
    overview: {
      totalTenants: items.length,
      riskyTenantCount: items.filter((item) => item.riskFlags.length > 0).length,
      ownerlessTenantCount: items.filter((item) => item.stats.ownerCount === 0).length,
      inactiveMemberCount: items.reduce((sum, item) => sum + (item.stats.inactiveMemberCount || 0), 0),
      unrestrictedMemberCount: items.reduce((sum, item) => sum + (item.stats.unrestrictedMemberCount || 0), 0),
      auditedTenantCount: items.filter((item) => item.stats.latestAuditAt).length,
    },
    items,
  };
}

module.exports = {
  createTenant,
  listTenants,
  switchTenant,
  getTenantProfile,
  updateTenantProfile,
  searchUsers,
  updateMyProfile,
  listTenantAuditLogs,
  getPlatformTenantAuditLogs,
  listMembers,
  upsertMember,
  removeMember,
  listMyTasks,
  updateMyTaskStatus,
  getPlatformOverview,
  getPlatformGovernance,
};

