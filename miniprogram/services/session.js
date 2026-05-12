const { callBff } = require('./cloud');

const farmService = require('./farm');
const metadataService = require('./metadata');
const tenantContext = require('../utils/tenant-context');

const PAGE_INTENT_KEY = 'smart-breeding-page-intent';

function getAppSafe() {
  try {
    return typeof getApp === 'function' ? getApp() : null;
  } catch (error) {
    return null;
  }
}

function normalizePagePath(path = '') {
  const value = String(path || '').trim();
  if (!value) {
    return '';
  }
  return value.startsWith('/') ? value : `/${value}`;
}

function readPageIntent() {
  try {
    const app = getAppSafe();
    const intent = (app && app.globalData && app.globalData.pageIntent) || wx.getStorageSync(PAGE_INTENT_KEY) || null;
    if (!intent) {
      return null;
    }
    return {
      ...intent,
      page: normalizePagePath(intent.page),
      tenantId: String(intent.tenantId || ''),
      farmId: String(intent.farmId || ''),
      unitId: String(intent.unitId || ''),
      bizId: String(intent.bizId || ''),
      eventType: String(intent.eventType || '').toUpperCase(),
      messageId: String(intent.messageId || ''),
    };

  } catch (error) {
    return null;
  }
}

function clearPageIntent() {
  try {
    const app = getAppSafe();
    if (app && app.globalData) {
      app.globalData.pageIntent = null;
    }
    wx.removeStorageSync(PAGE_INTENT_KEY);
  } catch (error) {
    // ignore clear failure to avoid blocking page flow
  }
}

function setPageIntent(intent = {}) {
  const page = normalizePagePath(intent.page);
  if (!page) {
    clearPageIntent();
    return null;
  }

  const safeIntent = {
    page,
    tenantId: String(intent.tenantId || ''),
    farmId: String(intent.farmId || ''),
    unitId: String(intent.unitId || ''),
    bizId: String(intent.bizId || ''),
    eventType: String(intent.eventType || '').toUpperCase(),
    messageId: String(intent.messageId || ''),
  };


  try {
    const app = getAppSafe();
    if (app && app.globalData) {
      app.globalData.pageIntent = safeIntent;
    }
    wx.setStorageSync(PAGE_INTENT_KEY, safeIntent);
  } catch (error) {
    // ignore persist failure to avoid blocking navigation
  }

  return safeIntent;
}

function consumePageIntent(page = '', options = {}) {
  const normalizedPage = normalizePagePath(page);
  const optionIntent = {
    page: normalizedPage,
    tenantId: String((options || {}).tenantId || ''),
    farmId: String((options || {}).farmId || ''),
    unitId: String((options || {}).unitId || ''),
    bizId: String((options || {}).bizId || ''),
    eventType: String((options || {}).eventType || '').toUpperCase(),
    messageId: String((options || {}).messageId || ''),
  };

  if (optionIntent.tenantId || optionIntent.farmId || optionIntent.unitId || optionIntent.bizId || optionIntent.eventType || optionIntent.messageId) {
    return optionIntent;
  }


  const storedIntent = readPageIntent();
  if (!storedIntent || storedIntent.page !== normalizedPage) {
    return null;
  }
  clearPageIntent();
  return storedIntent;
}

async function fetchSession() {
  const result = await callBff('getSession');
  const sessionData = ((result || {}).data) || {};
  const app = getAppSafe();
  if (app && app.setSession) {
    app.setSession(sessionData);
  }

  const resolvedContext = tenantContext.resolveContext(sessionData);
  tenantContext.persistContext(resolvedContext);
  if (app && app.setTenantContext) {
    app.setTenantContext(resolvedContext);
  }

  return sessionData;
}


function getSession() {
  const app = getAppSafe();
  return (app && app.globalData && app.globalData.session) || null;
}

function getContext() {
  const app = getAppSafe();
  return (app && app.globalData && app.globalData.tenantContext) || tenantContext.readContext();
}

async function initTenantPage(options = {}) {
  const {
    session: providedSession = null,
    includeFarms = true,
    includeSpeciesTemplates = false,
    refreshSession = false,
  } = options;
  const session = providedSession || (!refreshSession && getSession()) || await fetchSession();
  const baseContext = tenantContext.resolveContext(session, tenantContext.readContext());
  const tenantId = baseContext.tenantId || session.currentTenantId || '';

  const [farmsResult, templatesResult] = await Promise.all([
    includeFarms && tenantId
      ? farmService.listFarms(tenantId, 'ACTIVE')
      : Promise.resolve({ data: { items: [] } }),
    includeSpeciesTemplates
      ? metadataService.ensureSpeciesTemplates()
      : Promise.resolve({ data: { items: metadataService.readSpeciesTemplates() } }),
  ]);

  const farms = (((farmsResult || {}).data || {}).items) || [];
  const context = includeFarms
    ? tenantContext.resolveFarmContext(session, farms, baseContext)
    : baseContext;

  tenantContext.persistContext(context);

  return {
    session,
    tenantId,
    farms,
    context,
    speciesTemplates: (((templatesResult || {}).data || {}).items) || [],
  };
}

async function bootstrapTenantPage(page, options = {}) {
  const {
    initOptions = {},
    pagePath = '',
    onPageReady = null,
    onIntent = null,
  } = options;

  const pageState = await initTenantPage(initOptions);
  const readyResult = typeof onPageReady === 'function'
    ? await onPageReady(pageState)
    : null;
  const skipIntent = !!(readyResult && readyResult.skipIntent);

  if (!skipIntent && pagePath && typeof onIntent === 'function') {
    const intent = consumePageIntent(pagePath, page && page.entryOptions);
    if (page) {
      page.entryOptions = null;
    }
    if (intent) {
      await onIntent(intent, pageState, readyResult);
    }
  } else if (page) {
    page.entryOptions = null;
  }

  return {
    pageState,
    readyResult,
  };
}

async function switchTenant(tenantId) {
  await callBff('switchTenant', { tenantId });
  clearPageIntent();
  return fetchSession();
}

module.exports = {
  fetchSession,
  getSession,
  getContext,
  initTenantPage,
  bootstrapTenantPage,
  switchTenant,
  setPageIntent,
  consumePageIntent,
  clearPageIntent,
};


