const { COLLECTIONS, addDoc, buildId, countDocs, listDocs, putDoc, safeGet, updateDoc } = require('../lib/db');
const { ensureFarmScope, ensureRole, ensureTenantReadAccess } = require('../lib/tenant-guard');
const { normalizeArray, pickPagination, requireFields, sanitizeText } = require('../lib/validator');

function buildBindingId(tenantId, openid) {
  return buildId('message-binding', tenantId, openid);
}

function buildRuleId(tenantId, eventType, role, channel) {
  return buildId('notification-rule', tenantId, eventType, role, channel);
}

function normalizeChannels(value) {
  const candidates = normalizeArray(value).map((item) => String(item).trim().toUpperCase());
  return candidates.filter((item) => ['INBOX', 'MINIPROGRAM', 'OFFICIAL_ACCOUNT'].includes(item));
}

function defaultTemplateMap(source = {}) {
  return typeof source === 'object' && source ? source : {};
}

function buildSubscribeTemplateIds(rules = []) {
  return Array.from(new Set((rules || [])
    .filter((item) => String(item.channel || '').toUpperCase() === 'MINIPROGRAM' && item.templateId)
    .map((item) => sanitizeText(item.templateId))
    .filter(Boolean)));
}

async function getMessageCenter({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }
  const bindingId = buildBindingId(payload.tenantId, session.openid);
  const [binding, messages, unreadCount, notificationRules] = await Promise.all([
    safeGet(COLLECTIONS.messageBindings, bindingId),
    listDocs(COLLECTIONS.messageInbox, { tenantId: payload.tenantId, receiverOpenid: session.openid }, {
      ...pickPagination(payload),
      orderByField: 'createdAt',
      orderByDirection: 'desc',
    }),
    countDocs(COLLECTIONS.messageInbox, { tenantId: payload.tenantId, receiverOpenid: session.openid, read: false }),
    listDocs(COLLECTIONS.notificationRules, { tenantId: payload.tenantId }, { orderByField: 'updatedAt', orderByDirection: 'desc', limit: 50 }),
  ]);
  return {
    binding,
    messages,
    unreadCount,
    rules: hasOwnerPermission(session, payload.tenantId) ? notificationRules : [],
    subscribeTemplateIds: buildSubscribeTemplateIds(notificationRules),
    unionidReady: !!session.unionid,
  };
}


function hasOwnerPermission(session, tenantId) {
  try {
    ensureRole(session, 'OWNER', tenantId);
    return true;
  } catch (error) {
    return false;
  }
}

async function upsertMessageBinding({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  const bindingId = buildBindingId(payload.tenantId, session.openid);
  const binding = await putDoc(COLLECTIONS.messageBindings, bindingId, {
    tenantId: payload.tenantId,
    openid: session.openid,
    unionid: session.unionid || '',
    miniprogramAppId: session.appid || '',
    displayName: sanitizeText(payload.displayName, (session.userProfile || {}).displayName || ''),
    channels: normalizeChannels(payload.channels).length ? normalizeChannels(payload.channels) : ['INBOX'],
    officialOpenid: sanitizeText(payload.officialOpenid),
    officialAppId: sanitizeText(payload.officialAppId),

    subscribeStatusMap: defaultTemplateMap(payload.subscribeStatusMap),
    subscribeTemplates: defaultTemplateMap(payload.subscribeTemplates),
    officialTemplates: defaultTemplateMap(payload.officialTemplates),
    status: sanitizeText(payload.status, 'ACTIVE').toUpperCase(),
    lastAuthorizedAt: new Date().toISOString(),
  }, { merge: true });
  return { binding };
}

async function listNotificationRules({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'OWNER', payload.tenantId);
  const items = await listDocs(COLLECTIONS.notificationRules, { tenantId: payload.tenantId }, {
    ...pickPagination(payload),
    orderByField: 'updatedAt',
    orderByDirection: 'desc',
  });
  return { items };
}

async function upsertNotificationRule({ session, payload }) {
  requireFields(payload, ['tenantId', 'eventType', 'role', 'channel']);
  ensureRole(session, 'OWNER', payload.tenantId);
  const eventType = sanitizeText(payload.eventType).toUpperCase();
  const role = sanitizeText(payload.role).toUpperCase();
  const channel = sanitizeText(payload.channel).toUpperCase();
  const rule = await putDoc(COLLECTIONS.notificationRules, buildRuleId(payload.tenantId, eventType, role, channel), {
    tenantId: payload.tenantId,
    eventType,
    role,
    channel,
    enabled: payload.enabled !== false,
    severityScope: normalizeArray(payload.severityScope),
    scheduleType: sanitizeText(payload.scheduleType, 'REALTIME').toUpperCase(),
    templateId: sanitizeText(payload.templateId),
    templatePayload: payload.templatePayload || {},
    miniprogramPage: sanitizeText(payload.miniprogramPage),
    cooldownMinutes: Number(payload.cooldownMinutes) || 30,
  }, { merge: true });
  return { rule };
}

async function seedNotificationRules({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'OWNER', payload.tenantId);
  const defaults = [
    { eventType: 'ALERT', role: 'TECHNICIAN', channel: 'INBOX', enabled: true, scheduleType: 'REALTIME', miniprogramPage: '/pages/alerts/index', cooldownMinutes: 15 },
    { eventType: 'ALERT', role: 'MANAGER', channel: 'INBOX', enabled: true, scheduleType: 'REALTIME', miniprogramPage: '/pages/alerts/index', cooldownMinutes: 15 },
    { eventType: 'ALERT', role: 'OWNER', channel: 'INBOX', enabled: true, scheduleType: 'REALTIME', miniprogramPage: '/pages/alerts/index', cooldownMinutes: 30 },
    { eventType: 'ALERT', role: 'MANAGER', channel: 'MINIPROGRAM', enabled: false, scheduleType: 'REALTIME', miniprogramPage: '/pages/alerts/index', cooldownMinutes: 15 },
    { eventType: 'TASK', role: 'TECHNICIAN', channel: 'INBOX', enabled: true, scheduleType: 'REALTIME', miniprogramPage: '/pages/workbench/index', cooldownMinutes: 15 },
    { eventType: 'DAILY_REPORT', role: 'MANAGER', channel: 'INBOX', enabled: true, scheduleType: 'DAILY', miniprogramPage: '/pages/reporting/index', cooldownMinutes: 720 },
    { eventType: 'DAILY_REPORT', role: 'OWNER', channel: 'INBOX', enabled: true, scheduleType: 'DAILY', miniprogramPage: '/pages/reporting/index', cooldownMinutes: 720 },
    { eventType: 'DAILY_REPORT', role: 'OWNER', channel: 'MINIPROGRAM', enabled: false, scheduleType: 'DAILY', miniprogramPage: '/pages/reporting/index', cooldownMinutes: 720 },
    { eventType: 'DAILY_REPORT', role: 'OWNER', channel: 'OFFICIAL_ACCOUNT', enabled: false, scheduleType: 'DAILY', miniprogramPage: '/pages/reporting/index', cooldownMinutes: 720 },
    { eventType: 'AI_DIGEST', role: 'MANAGER', channel: 'INBOX', enabled: true, scheduleType: 'REALTIME', miniprogramPage: '/pages/ai-advisor/index', cooldownMinutes: 120 },
    { eventType: 'AI_DIGEST', role: 'OWNER', channel: 'INBOX', enabled: true, scheduleType: 'REALTIME', miniprogramPage: '/pages/ai-advisor/index', cooldownMinutes: 120 },
    { eventType: 'AI_DIGEST', role: 'OWNER', channel: 'OFFICIAL_ACCOUNT', enabled: false, scheduleType: 'REALTIME', miniprogramPage: '/pages/ai-advisor/index', cooldownMinutes: 120 },
  ];
  const items = await Promise.all(defaults.map(async (item) => {
    const ruleId = buildRuleId(payload.tenantId, item.eventType, item.role, item.channel);
    const existing = await safeGet(COLLECTIONS.notificationRules, ruleId);
    return putDoc(
      COLLECTIONS.notificationRules,
      ruleId,
      {
        tenantId: payload.tenantId,
        eventType: item.eventType,
        role: item.role,
        channel: item.channel,
        enabled: existing && existing.enabled !== undefined ? existing.enabled : item.enabled,
        severityScope: (existing && existing.severityScope) || item.severityScope || [],
        scheduleType: (existing && existing.scheduleType) || item.scheduleType || 'REALTIME',
        templateId: (existing && existing.templateId) || item.templateId || '',
        templatePayload: (existing && existing.templatePayload) || item.templatePayload || {},
        miniprogramPage: (existing && existing.miniprogramPage) || item.miniprogramPage || '/pages/messages/index',
        cooldownMinutes: (existing && existing.cooldownMinutes) || item.cooldownMinutes || 30,
      },
      { merge: true },
    );
  }));
  return { items };
}

async function markMessageRead({ session, payload }) {
  requireFields(payload, ['messageId']);
  const message = await safeGet(COLLECTIONS.messageInbox, payload.messageId);
  requireFields({ message }, ['message']);
  requireFields({ tenantId: message.tenantId }, ['tenantId']);
  ensureTenantReadAccess(session, 'TECHNICIAN', message.tenantId);
  requireFields({ openid: message.receiverOpenid }, ['openid']);
  if (message.receiverOpenid !== session.openid) {
    throw new Error('无权操作该消息');
  }
  await updateDoc(COLLECTIONS.messageInbox, payload.messageId, {
    read: true,
    readAt: new Date().toISOString(),
  });
  return { message: await safeGet(COLLECTIONS.messageInbox, payload.messageId) };
}

async function listMessageDeliveryLogs({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureTenantReadAccess(session, 'MANAGER', payload.tenantId);
  const items = await listDocs(COLLECTIONS.messageDeliveryLogs, { tenantId: payload.tenantId }, {
    ...pickPagination(payload),
    orderByField: 'createdAt',
    orderByDirection: 'desc',
  });
  return { items };
}

module.exports = {
  getMessageCenter,
  upsertMessageBinding,
  listNotificationRules,
  upsertNotificationRule,
  seedNotificationRules,
  markMessageRead,
  listMessageDeliveryLogs,
};
