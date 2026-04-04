const { COLLECTIONS, addDoc, buildId, countDocs, listDocs, putDoc, safeGet, updateDoc, uniqueCode } = require('../lib/db');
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

  await updateDoc(COLLECTIONS.userProfiles, session.profileId || buildId('user', session.openid), {
    currentTenantId: tenantId,
  });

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

async function listMembers({ session, payload }) {
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  const items = await listDocs(
    COLLECTIONS.tenantMemberships,
    { tenantId: membership.tenantId },
    { orderByField: 'updatedAt', orderByDirection: 'desc', limit: 100 },
  );

  return { items };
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

  const member = await putDoc(COLLECTIONS.tenantMemberships, docId, {
    tenantId: payload.tenantId,
    openid: sanitizeText(payload.openid, memberIdentity),
    userId: sanitizeText(payload.userId, memberIdentity),
    customUserId: sanitizeText(payload.customUserId),
    role: memberRole,
    status: payload.status || 'ACTIVE',
    displayName: sanitizeText(payload.displayName),
    farmIds: nextFarmIds,
    unitIds: nextUnitIds,
    isDefault: !!payload.isDefault,
    joinedAt: existing && existing.joinedAt ? existing.joinedAt : new Date().toISOString(),
  }, { merge: true });

  return { member };
}

async function removeMember({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'OWNER', payload.tenantId);

  const memberIdentity = resolveMemberIdentity(payload);
  assert(memberIdentity, 'BAD_REQUEST', '缺少必要参数: identityId');
  assert(memberIdentity !== session.openid, 'BAD_REQUEST', '不能移除自己');

  const docId = buildId('membership', payload.tenantId, memberIdentity);
  await updateDoc(COLLECTIONS.tenantMemberships, docId, {
    status: 'INACTIVE',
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
  const queryOptions = { orderByField: 'dueAt', orderByDirection: 'asc', limit: 50 };

  const taskByAssignee = await Promise.all(
    statusCandidates.map((status) => listDocs(
      COLLECTIONS.tasks,
      { tenantId, assigneeOpenid: session.openid, status, ...wherePatch },
      queryOptions,
    )),
  );

  const taskByRole = await Promise.all(
    visibleRoles.flatMap((role) => statusCandidates.map((status) => listDocs(
      COLLECTIONS.tasks,
      { tenantId, role, status, ...wherePatch },
      queryOptions,
    ))),
  );

  return { items: mergeTaskItems([...taskByAssignee, ...taskByRole]).slice(0, 50) };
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
    tenant: {
      _id: tenant._id,
      tenantCode: tenant.tenantCode || '',
      tenantName: tenant.tenantName || '',
      status: tenant.status || '',
      primarySpeciesCode: tenant.primarySpeciesCode || '',
      defaultFarmId: tenant.defaultFarmId || '',
      createdAt: tenant.createdAt || '',
      updatedAt: tenant.updatedAt || '',
    },
    owner: ownerMembership
      ? {
        displayName: ownerMembership.displayName || '',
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

module.exports = {
  createTenant,
  listTenants,
  switchTenant,
  getTenantProfile,
  updateTenantProfile,
  listMembers,
  upsertMember,
  removeMember,
  listMyTasks,
  updateMyTaskStatus,
  getPlatformOverview,
};

