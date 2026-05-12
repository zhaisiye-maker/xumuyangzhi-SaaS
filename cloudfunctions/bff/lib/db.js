const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();
const _ = db.command;

const COLLECTIONS = {
  userProfiles: 'user_profiles',
  tenantMemberships: 'tenant_memberships',
  tenants: 'tenants',
  farms: 'farms',
  breedingUnits: 'breeding_units',
  speciesTemplates: 'species_templates',
  tenantSpeciesConfigs: 'tenant_species_configs',
  indicatorDefinitions: 'indicator_definitions',
  stageDefinitions: 'stage_definitions',
  alertRules: 'alert_rules',
  metricRecords: 'metric_records',
  metricAggHourly: 'metric_agg_hourly',
  metricAggDaily: 'metric_agg_daily',
  inventoryLedger: 'inventory_ledger',
  costLedger: 'cost_ledger',
  marketPrices: 'market_prices',
  profitSnapshots: 'profit_snapshots',
  reportSnapshots: 'report_snapshots',
  weatherSnapshots: 'weather_snapshots',
  aiAdviceRecords: 'ai_advice_records',
  alerts: 'alerts',
  tasks: 'tasks',
  messageBindings: 'message_bindings',
  notificationRules: 'notification_rules',
  messageDeliveryLogs: 'message_delivery_logs',
  messageInbox: 'message_inbox',
  tenantAuditLogs: 'tenant_audit_logs',
  schedulerJobRuns: 'scheduler_job_runs',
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

function isNotFoundError(error) {
  const message = `${(error && (error.errMsg || error.message)) || ''}`;
  return /document.get:fail|document does not exist|not exists|404|不存在/i.test(message);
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
    if (isNotFoundError(error)) {
      return null;
    }
    throw error;
  }
}

function buildQuery(collectionName, where = {}, options = {}) {
  let query = db.collection(collectionName).where(where);

  if (options.orderByField) {
    query = query.orderBy(
      options.orderByField,
      options.orderByDirection === 'asc' ? 'asc' : 'desc',
    );
  }

  if (Number.isFinite(options.skip) && options.skip > 0) {
    query = query.skip(options.skip);
  }

  if (Number.isFinite(options.limit) && options.limit > 0) {
    query = query.limit(options.limit);
  }

  return query;
}

async function listDocs(collectionName, where = {}, options = {}) {
  const result = await buildQuery(collectionName, where, options).get();
  return result.data || [];
}

async function listAllDocs(collectionName, where = {}, options = {}) {
  const batchSize = Math.max(1, Math.min(Number(options.batchSize) || Number(options.limit) || 100, 100));
  const maxItems = Number.isFinite(options.maxItems) && options.maxItems > 0
    ? Math.floor(options.maxItems)
    : Infinity;
  const items = [];
  let skip = Number.isFinite(options.skip) && options.skip > 0 ? Math.floor(options.skip) : 0;

  while (items.length < maxItems) {
    const remaining = Number.isFinite(maxItems) ? Math.max(maxItems - items.length, 0) : batchSize;
    const limit = Number.isFinite(maxItems) ? Math.min(batchSize, remaining) : batchSize;
    if (limit <= 0) {
      break;
    }

    const batch = await listDocs(collectionName, where, {
      ...options,
      skip,
      limit,
    });
    items.push(...batch);

    if (batch.length < limit) {
      break;
    }
    skip += batch.length;
  }

  return items;
}

async function countDocs(collectionName, where = {}) {

  const result = await db.collection(collectionName).where(where).count();
  return result.total || 0;
}

async function putDoc(collectionName, docId, payload, options = {}) {
  const { merge = true } = options;
  const existing = await safeGet(collectionName, docId);
  const sanitizedPayload = sanitizeDocPayload(payload);

  if (existing && merge) {
    const patch = {
      ...sanitizedPayload,
      updatedAt: nowIso(),
    };
    await db.collection(collectionName).doc(docId).update({ data: patch });
    return { ...existing, ...patch, _id: docId };
  }

  const timestamp = nowIso();
  const data = {
    ...sanitizedPayload,
    createdAt: existing && existing.createdAt ? existing.createdAt : timestamp,
    updatedAt: timestamp,
  };

  await db.collection(collectionName).doc(docId).set({ data });
  return { _id: docId, ...data };
}

async function addDoc(collectionName, payload, docId) {
  const timestamp = nowIso();
  const sanitizedPayload = sanitizeDocPayload(payload);
  const data = {
    ...sanitizedPayload,
    createdAt: sanitizedPayload.createdAt || timestamp,
    updatedAt: sanitizedPayload.updatedAt || timestamp,
  };

  if (docId) {
    await db.collection(collectionName).doc(docId).set({ data });
    return { _id: docId, ...data };
  }

  const result = await db.collection(collectionName).add({ data });
  return { _id: result._id, ...data };
}

async function updateDoc(collectionName, docId, payload) {
  const patch = {
    ...sanitizeDocPayload(payload),
    updatedAt: nowIso(),
  };
  await db.collection(collectionName).doc(docId).update({ data: patch });
  return patch;
}


async function removeDoc(collectionName, docId) {
  return db.collection(collectionName).doc(docId).remove();
}

async function removeMany(collectionName, where = {}) {
  return db.collection(collectionName).where(where).remove();
}

module.exports = {
  cloud,
  db,
  _,
  COLLECTIONS,
  nowIso,
  buildId,
  uniqueCode,
  safeGet,
  listDocs,
  listAllDocs,
  countDocs,

  putDoc,
  addDoc,
  updateDoc,
  removeDoc,
  removeMany,
};
