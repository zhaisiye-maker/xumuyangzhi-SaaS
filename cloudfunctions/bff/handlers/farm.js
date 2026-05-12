const { COLLECTIONS, addDoc, listDocs, safeGet, updateDoc, uniqueCode } = require('../lib/db');
const { ensureFarmScope, ensureRole, ensureTenantReadAccess, ensureUnitScope } = require('../lib/tenant-guard');


const { assert, normalizeArray, pickPagination, pickSort, requireFields, sanitizeText } = require('../lib/validator');

function normalizeCoordinate(value, fieldLabel, min, max) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const number = Number(value);
  assert(Number.isFinite(number), 'BAD_REQUEST', `${fieldLabel}格式不正确`);
  assert(number >= min && number <= max, 'BAD_REQUEST', `${fieldLabel}超出范围`);
  return Number(number.toFixed(6));
}

function buildLocationPayload(payload = {}, existingLocation = {}) {
  const hasLocationField = payload.lat !== undefined || payload.lng !== undefined;
  if (!hasLocationField) {
    return undefined;
  }

  const nextLocation = {
    ...((existingLocation && typeof existingLocation === 'object') ? existingLocation : {}),
  };

  if (payload.lat !== undefined) {
    nextLocation.lat = normalizeCoordinate(payload.lat, '纬度', -90, 90);
  }

  if (payload.lng !== undefined) {
    nextLocation.lng = normalizeCoordinate(payload.lng, '经度', -180, 180);
  }

  const hasLat = Number.isFinite(nextLocation.lat);
  const hasLng = Number.isFinite(nextLocation.lng);
  assert(hasLat === hasLng, 'BAD_REQUEST', '经纬度需要同时填写');
  return hasLat && hasLng ? { lat: nextLocation.lat, lng: nextLocation.lng } : {};
}

async function listFarms({ session, payload }) {
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  const where = {
    tenantId: membership.tenantId,
  };


  if (payload.status) {
    where.status = payload.status;
  }

  const scopedFarmIds = normalizeArray(membership.farmIds);
  let items = await listDocs(COLLECTIONS.farms, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'updatedAt', 'desc'),
  });

  if (membership.role !== 'OWNER' && scopedFarmIds.length) {
    items = items.filter((item) => scopedFarmIds.includes(item._id));
  }

  return { items };
}

async function createFarm({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmName']);
  ensureRole(session, 'MANAGER', payload.tenantId);

  const farm = await addDoc(COLLECTIONS.farms, {
    tenantId: payload.tenantId,
    farmCode: payload.farmCode || uniqueCode('farm'),
    farmName: sanitizeText(payload.farmName),
    region: sanitizeText(payload.region),
    address: sanitizeText(payload.address),
    managerName: sanitizeText(payload.managerName),
    managerMobile: sanitizeText(payload.managerMobile),
    location: buildLocationPayload(payload) || {},
    speciesCodes: normalizeArray(payload.speciesCodes),
    status: payload.status || 'ACTIVE',
    tags: normalizeArray(payload.tags),
    createdBy: session.openid,
  });

  const tenant = await safeGet(COLLECTIONS.tenants, payload.tenantId);
  if (tenant && !tenant.defaultFarmId) {
    await updateDoc(COLLECTIONS.tenants, payload.tenantId, {
      defaultFarmId: farm._id,
    });
  }

  return { farm };
}

async function updateFarm({ session, payload }) {
  requireFields(payload, ['farmId']);
  const farm = await safeGet(COLLECTIONS.farms, payload.farmId);
  ensureRole(session, 'MANAGER', farm.tenantId);
  ensureFarmScope(
    (session.memberships || []).find((item) => item.tenantId === farm.tenantId),
    payload.farmId,
  );

  const patch = {};
  ['farmName', 'region', 'address', 'managerName', 'managerMobile', 'status'].forEach((field) => {
    if (payload[field] !== undefined) {
      patch[field] = sanitizeText(payload[field]);
    }
  });

  if (payload.tags) {
    patch.tags = normalizeArray(payload.tags);
  }

  if (payload.speciesCodes) {
    patch.speciesCodes = normalizeArray(payload.speciesCodes);
  }

  const location = buildLocationPayload(payload, farm.location);
  if (location !== undefined) {
    patch.location = location;
  }

  await updateDoc(COLLECTIONS.farms, payload.farmId, patch);
  return { farm: await safeGet(COLLECTIONS.farms, payload.farmId) };
}

async function listUnits({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureRole(session, 'TECHNICIAN', payload.tenantId);
  const where = { tenantId: membership.tenantId };

  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
    where.farmId = payload.farmId;
  }

  if (payload.status) {
    where.status = payload.status;
  }

  let items = await listDocs(COLLECTIONS.breedingUnits, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'updatedAt', 'desc'),
  });

  const scopedUnitIds = normalizeArray(membership.unitIds);
  if (membership.role !== 'OWNER' && scopedUnitIds.length) {
    items = items.filter((item) => scopedUnitIds.includes(item._id));
  }

  return { items };
}


async function createUnit({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmId', 'unitName', 'speciesCode']);
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);

  const unit = await addDoc(COLLECTIONS.breedingUnits, {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    unitCode: payload.unitCode || uniqueCode('unit'),
    unitName: sanitizeText(payload.unitName),
    speciesCode: sanitizeText(payload.speciesCode),
    stageCode: sanitizeText(payload.stageCode),
    capacity: Number(payload.capacity) || 0,
    quantity: Number(payload.quantity) || 0,
    healthStatus: sanitizeText(payload.healthStatus, 'NORMAL'),
    status: payload.status || 'ACTIVE',
    managerOpenid: payload.managerOpenid || '',
    tags: normalizeArray(payload.tags),
    metadata: payload.metadata || {},
    createdBy: session.openid,
  });

  return { unit };
}

async function updateUnit({ session, payload }) {
  requireFields(payload, ['unitId']);
  const unit = await safeGet(COLLECTIONS.breedingUnits, payload.unitId);
  const membership = ensureRole(session, 'MANAGER', unit.tenantId);
  ensureFarmScope(membership, unit.farmId);
  ensureUnitScope(membership, unit._id);


  const patch = {};
  ['unitName', 'speciesCode', 'stageCode', 'healthStatus', 'status', 'managerOpenid'].forEach((field) => {
    if (payload[field] !== undefined) {
      patch[field] = sanitizeText(payload[field]);
    }
  });

  ['capacity', 'quantity'].forEach((field) => {
    if (payload[field] !== undefined) {
      patch[field] = Number(payload[field]) || 0;
    }
  });

  if (payload.tags) {
    patch.tags = normalizeArray(payload.tags);
  }

  if (payload.metadata) {
    patch.metadata = payload.metadata;
  }

  await updateDoc(COLLECTIONS.breedingUnits, payload.unitId, patch);
  return { unit: await safeGet(COLLECTIONS.breedingUnits, payload.unitId) };
}

async function removeUnit({ session, payload }) {
  requireFields(payload, ['unitId']);
  const unit = await safeGet(COLLECTIONS.breedingUnits, payload.unitId);
  const membership = ensureRole(session, 'MANAGER', unit.tenantId);
  ensureFarmScope(membership, unit.farmId);
  ensureUnitScope(membership, unit._id);

  await updateDoc(COLLECTIONS.breedingUnits, payload.unitId, {
    status: 'ARCHIVED',
    archivedAt: new Date().toISOString(),
    archivedBy: session.openid,
  });
  return {
    success: true,
    unitId: payload.unitId,
    metricHistoryPolicy: 'RETAIN',
  };
}

module.exports = {
  listFarms,
  createFarm,
  updateFarm,
  listUnits,
  createUnit,
  updateUnit,
  removeUnit,
};
