const { COLLECTIONS, addDoc, countDocs, listDocs, safeGet, updateDoc } = require('../lib/db');
const { ensureFarmScope, ensureRole, ensureTenantReadAccess } = require('../lib/tenant-guard');

const { pickPagination, pickSort, requireFields, sanitizeText } = require('../lib/validator');

function normalizeBizDate(value) {
  return String(value || '').slice(0, 10);
}

function decorateMarketPrices(items = [], scope = 'TENANT') {
  return items.map((item) => ({
    ...item,
    marketScope: scope,
    sourceTenantId: item.tenantId || '',
  }));
}

async function listMarketPricesWithFallback(baseWhere = {}, options = {}, preferredTenantId = '') {
  const tenantItems = await listDocs(COLLECTIONS.marketPrices, {
    tenantId: preferredTenantId,
    ...baseWhere,
  }, options);
  if (tenantItems.length || baseWhere.source) {
    return {
      items: decorateMarketPrices(tenantItems, 'TENANT'),
      scope: 'TENANT',
    };
  }

  const systemItems = await listDocs(COLLECTIONS.marketPrices, {
    tenantId: 'system',
    ...baseWhere,
  }, options);
  return {
    items: decorateMarketPrices(systemItems, systemItems.length ? 'SYSTEM' : 'TENANT'),
    scope: systemItems.length ? 'SYSTEM' : 'TENANT',
  };
}

async function upsertProfitSnapshot({ session, payload }) {

  const existing = await listDocs(COLLECTIONS.profitSnapshots, {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    speciesCode: payload.speciesCode,
    snapshotDate: payload.snapshotDate,
  }, { limit: 1 });

  const patch = {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    speciesCode: sanitizeText(payload.speciesCode),
    snapshotDate: payload.snapshotDate,
    estimatedRevenue: Number(payload.estimatedRevenue) || 0,
    totalCost: Number(payload.totalCost) || 0,
    estimatedProfit: Number(payload.estimatedProfit) || 0,
    inventoryQuantity: Number(payload.inventoryQuantity) || 0,
    pricePerUnit: Number(payload.pricePerUnit) || 0,
    note: sanitizeText(payload.note),
  };

  if (existing[0]) {
    await updateDoc(COLLECTIONS.profitSnapshots, existing[0]._id, patch);
    return safeGet(COLLECTIONS.profitSnapshots, existing[0]._id);
  }

  return addDoc(COLLECTIONS.profitSnapshots, {
    ...patch,
    createdBy: session.openid,
  });
}

async function writeCostLedger({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmId', 'costType', 'amount', 'bizDate']);
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);

  const item = await addDoc(COLLECTIONS.costLedger, {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    speciesCode: sanitizeText(payload.speciesCode),
    unitId: payload.unitId || '',
    costType: sanitizeText(payload.costType),
    amount: Number(payload.amount) || 0,
    bizDate: normalizeBizDate(payload.bizDate),
    vendorName: sanitizeText(payload.vendorName),
    note: sanitizeText(payload.note),
    createdBy: session.openid,
  });

  return { item };
}

async function listCostLedger({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureRole(session, 'TECHNICIAN', payload.tenantId);
  const where = { tenantId: payload.tenantId };
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
    where.farmId = payload.farmId;
  }
  ['speciesCode', 'costType', 'bizDate'].forEach((field) => {
    if (payload[field]) {
      where[field] = field === 'bizDate' ? normalizeBizDate(payload[field]) : payload[field];
    }
  });

  const items = await listDocs(COLLECTIONS.costLedger, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'bizDate', 'desc'),
  });
  return { items };
}

async function writeMarketPrice({ session, payload }) {
  requireFields(payload, ['tenantId', 'speciesCode', 'priceDate', 'price']);
  ensureRole(session, 'MANAGER', payload.tenantId);
  const speciesCode = sanitizeText(payload.speciesCode);
  const priceDate = normalizeBizDate(payload.priceDate);
  const source = sanitizeText(payload.source, 'manual');
  const existing = await listDocs(COLLECTIONS.marketPrices, {
    tenantId: payload.tenantId,
    speciesCode,
    priceDate,
    source,
  }, { limit: 1 });

  const patch = {
    tenantId: payload.tenantId,
    speciesCode,
    priceDate,
    price: Number(payload.price) || 0,
    source,
    productName: sanitizeText(payload.productName),
    note: sanitizeText(payload.note),
  };

  if (existing[0]) {
    await updateDoc(COLLECTIONS.marketPrices, existing[0]._id, patch);
    return { item: await safeGet(COLLECTIONS.marketPrices, existing[0]._id) };
  }

  const item = await addDoc(COLLECTIONS.marketPrices, {
    ...patch,
    createdBy: session.openid,
  });
  return { item };
}

async function listMarketPrices({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'TECHNICIAN', payload.tenantId);
  const where = {};
  ['speciesCode', 'priceDate', 'source'].forEach((field) => {
    if (payload[field]) {
      where[field] = field === 'priceDate' ? normalizeBizDate(payload[field]) : payload[field];
    }
  });

  return listMarketPricesWithFallback(where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'priceDate', 'desc'),
  }, payload.tenantId);
}


async function writeProfitSnapshot({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmId', 'speciesCode', 'snapshotDate']);
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);

  const item = await upsertProfitSnapshot({
    session,
    payload: {
      ...payload,
      snapshotDate: normalizeBizDate(payload.snapshotDate),
    },
  });
  return { item };
}

async function generateProfitSnapshot({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmId', 'speciesCode', 'snapshotDate']);
  const membership = ensureRole(session, 'MANAGER', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);

  const snapshotDate = normalizeBizDate(payload.snapshotDate);
  const speciesCode = sanitizeText(payload.speciesCode);
  const units = await listAllDocs(COLLECTIONS.breedingUnits, {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    speciesCode,
    status: 'ACTIVE',
  }, {
    orderByField: 'updatedAt',
    orderByDirection: 'desc',
    batchSize: 100,
  });

  const inventoryQuantity = units.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const marketPriceResult = await listMarketPricesWithFallback({
    speciesCode,
  }, {
    orderByField: 'priceDate',
    orderByDirection: 'desc',
    batchSize: 100,
    scanAll: true,
  }, payload.tenantId);
  const marketPrices = marketPriceResult.items || [];
  const matchedPrice = marketPrices.find((item) => normalizeBizDate(item.priceDate) <= snapshotDate) || marketPrices[0] || null;

  const pricePerUnit = matchedPrice ? Number(matchedPrice.price) || 0 : 0;

  const costItems = await listAllDocs(COLLECTIONS.costLedger, {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    speciesCode,
    bizDate: snapshotDate,
  }, {
    orderByField: 'bizDate',
    orderByDirection: 'desc',
    batchSize: 100,
  });
  const totalCost = costItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const estimatedRevenue = Number((inventoryQuantity * pricePerUnit).toFixed(2));
  const estimatedProfit = Number((estimatedRevenue - totalCost).toFixed(2));

  const item = await upsertProfitSnapshot({
    session,
    payload: {
      tenantId: payload.tenantId,
      farmId: payload.farmId,
      speciesCode,
      snapshotDate,
      estimatedRevenue,
      totalCost,
      estimatedProfit,
      inventoryQuantity,
      pricePerUnit,
      note: sanitizeText(payload.note, `按当日成本与最近${marketPriceResult.scope === 'SYSTEM' ? '系统' : '租户'}行情自动生成`),
    },
  });


  return {
    item,
    breakdown: {
      inventoryQuantity,
      pricePerUnit,
      costCount: costItems.length,
      totalCost,
      estimatedRevenue,
      estimatedProfit,
    },
  };
}

async function getProfitOverview({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  const where = { tenantId: payload.tenantId };

  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
    where.farmId = payload.farmId;
  }
  if (payload.speciesCode) {
    where.speciesCode = payload.speciesCode;
  }

  const snapshots = await listDocs(COLLECTIONS.profitSnapshots, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'snapshotDate', 'desc'),
  });

  const latest = snapshots[0] || null;
  const count = await countDocs(COLLECTIONS.profitSnapshots, where);
  return {
    latest,
    items: snapshots,
    total: count,
  };
}

module.exports = {
  writeCostLedger,
  listCostLedger,
  writeMarketPrice,
  listMarketPrices,
  writeProfitSnapshot,
  generateProfitSnapshot,
  getProfitOverview,
};
