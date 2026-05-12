const { callBff } = require('./cloud');

const SPECIES_TEMPLATE_STORAGE_KEY = 'smart-breeding-species-templates';

let speciesTemplatesCache = null;

function normalizeSpeciesTemplates(items = []) {
  const map = new Map();
  (Array.isArray(items) ? items : []).forEach((item) => {
    const speciesCode = String((item && item.speciesCode) || '').trim();
    if (!speciesCode) {
      return;
    }
    map.set(speciesCode, {
      ...(item || {}),
      speciesCode,
      displayName: String((item && item.displayName) || speciesCode).trim() || speciesCode,
    });
  });
  return Array.from(map.values());
}

function normalizeSpeciesConfigs(items = []) {
  return (Array.isArray(items) ? items : []).map((item) => ({
    ...(item || {}),
    speciesCode: String((item && item.speciesCode) || '').trim(),
    displayName: String((item && item.displayName) || '').trim(),
    enabled: item ? item.enabled !== false : false,
    farmIds: Array.isArray(item && item.farmIds) ? item.farmIds.filter(Boolean) : [],
  })).filter((item) => item.speciesCode);
}

function normalizeIndicatorDefinitions(items = []) {
  const map = new Map();
  (Array.isArray(items) ? items : []).forEach((item) => {
    const indicatorCode = String((item && item.indicatorCode) || '').trim();
    if (!indicatorCode || map.has(indicatorCode)) {
      return;
    }
    map.set(indicatorCode, {
      ...(item || {}),
      indicatorCode,
      indicatorName: String((item && item.indicatorName) || indicatorCode).trim() || indicatorCode,
      speciesCode: String((item && item.speciesCode) || '').trim(),
      unit: String((item && item.unit) || '').trim(),
      groupCode: String((item && item.groupCode) || '').trim(),
      threshold: (item && item.threshold) || {},
    });
  });
  return Array.from(map.values());
}

function readSpeciesTemplates() {
  if (Array.isArray(speciesTemplatesCache) && speciesTemplatesCache.length) {
    return speciesTemplatesCache;
  }

  try {
    const stored = wx.getStorageSync(SPECIES_TEMPLATE_STORAGE_KEY);
    const templates = normalizeSpeciesTemplates(stored);
    speciesTemplatesCache = templates;
    return templates;
  } catch (error) {
    return Array.isArray(speciesTemplatesCache) ? speciesTemplatesCache : [];
  }
}

function cacheSpeciesTemplates(items = []) {
  const templates = normalizeSpeciesTemplates(items);
  speciesTemplatesCache = templates;
  try {
    wx.setStorageSync(SPECIES_TEMPLATE_STORAGE_KEY, templates);
  } catch (error) {
    // ignore storage sync failure to avoid blocking page flow
  }
  return templates;
}

function resolveSpeciesLabel(speciesCode = '', templates = readSpeciesTemplates()) {
  const code = String(speciesCode || '').trim();
  if (!code) {
    return '未选择';
  }
  const target = normalizeSpeciesTemplates(templates).find((item) => item.speciesCode === code);
  return (target && (target.displayName || target.speciesCode)) || code;
}

function pickSpeciesCode(templates = readSpeciesTemplates(), preferredCode = '') {
  const normalizedTemplates = normalizeSpeciesTemplates(templates);
  const preferred = String(preferredCode || '').trim();
  if (preferred && normalizedTemplates.some((item) => item.speciesCode === preferred)) {
    return preferred;
  }
  return (normalizedTemplates[0] && normalizedTemplates[0].speciesCode) || preferred || 'pig';
}

function buildSpeciesOptions(templates = readSpeciesTemplates(), preferredCodes = []) {
  const normalizedTemplates = normalizeSpeciesTemplates(templates);
  const map = new Map();

  normalizedTemplates.forEach((item) => {
    map.set(item.speciesCode, {
      code: item.speciesCode,
      label: item.displayName || item.speciesCode,
    });
  });

  (Array.isArray(preferredCodes) ? preferredCodes : []).forEach((speciesCode) => {
    const code = String(speciesCode || '').trim();
    if (!code || map.has(code)) {
      return;
    }
    map.set(code, {
      code,
      label: resolveSpeciesLabel(code, normalizedTemplates),
    });
  });

  return Array.from(map.values());
}

function getEnabledSpeciesCodes(configs = [], farmId = '') {
  const targetFarmId = String(farmId || '').trim();
  const candidates = normalizeSpeciesConfigs(configs).filter((item) => {
    if (!item.enabled) {
      return false;
    }
    if (!targetFarmId || !item.farmIds.length) {
      return true;
    }
    return item.farmIds.includes(targetFarmId);
  });
  return Array.from(new Set(candidates.map((item) => item.speciesCode)));
}

function buildSpeciesOptionsFromTenantConfigs(configs = [], templates = readSpeciesTemplates(), farmId = '', preferredCodes = []) {
  const enabledCodes = getEnabledSpeciesCodes(configs, farmId);
  if (!enabledCodes.length) {
    return buildSpeciesOptions(templates, preferredCodes);
  }
  const options = buildSpeciesOptions(templates, enabledCodes.concat(preferredCodes || []));
  const allowedCodes = new Set(enabledCodes.concat((Array.isArray(preferredCodes) ? preferredCodes : []).filter(Boolean)));
  return options.filter((item) => allowedCodes.has(item.code));
}

function pickTenantSpeciesCode(configs = [], templates = readSpeciesTemplates(), farmId = '', preferredCode = '') {
  const options = buildSpeciesOptionsFromTenantConfigs(configs, templates, farmId, [preferredCode]);
  const preferred = String(preferredCode || '').trim();
  if (preferred && options.some((item) => item.code === preferred)) {
    return preferred;
  }
  return (options[0] && options[0].code) || pickSpeciesCode(templates, preferredCode);
}

function resolveIndicatorDefinition(indicatorCode = '', definitions = []) {
  const code = String(indicatorCode || '').trim();
  if (!code) {
    return null;
  }
  return normalizeIndicatorDefinitions(definitions).find((item) => item.indicatorCode === code) || null;
}

function resolveIndicatorLabel(indicatorCode = '', definitions = []) {
  const target = resolveIndicatorDefinition(indicatorCode, definitions);
  return (target && target.indicatorName) || String(indicatorCode || '').trim() || '现场指标';
}

function buildIndicatorOptions(definitions = [], preferredCode = '') {
  const items = normalizeIndicatorDefinitions(definitions).map((item) => ({
    code: item.indicatorCode,
    label: item.indicatorName,
    unit: item.unit || '',
    speciesCode: item.speciesCode || '',
    groupCode: item.groupCode || '',
  }));
  const preferred = String(preferredCode || '').trim();
  if (!preferred || items.some((item) => item.code === preferred)) {
    return items;
  }
  return items.concat({
    code: preferred,
    label: preferred,
    unit: '',
    speciesCode: '',
    groupCode: '',
  });
}

async function listSpeciesTemplates() {
  const result = await callBff('listSpeciesTemplates', { status: 'ACTIVE', limit: 30 });
  const items = cacheSpeciesTemplates(((result || {}).data || {}).items || []);
  return {
    ...result,
    data: {
      ...((result || {}).data || {}),
      items,
    },
  };
}

async function ensureSpeciesTemplates() {
  const cached = readSpeciesTemplates();
  if (cached.length) {
    return {
      success: true,
      data: {
        items: cached,
      },
    };
  }
  return listSpeciesTemplates();
}

function listTenantSpeciesConfigs(tenantId) {
  return callBff('listTenantSpeciesConfigs', { tenantId, limit: 50 });
}

function upsertTenantSpeciesConfig(payload) {
  return callBff('upsertTenantSpeciesConfig', payload);
}

function listIndicators(tenantId, speciesCode) {
  return callBff('listIndicators', { tenantId, speciesCode, limit: 100 });
}

function upsertIndicator(payload) {
  return callBff('upsertIndicator', payload);
}

function listStages(tenantId, speciesCode) {
  return callBff('listStages', { tenantId, speciesCode, limit: 100 });
}

function upsertStage(payload) {
  return callBff('upsertStage', payload);
}

function listAlertRules(tenantId, farmId) {
  return callBff('listAlertRules', { tenantId, farmId, limit: 100 });
}

function upsertAlertRule(payload) {
  return callBff('upsertAlertRule', payload);
}

function bootstrapSpeciesAssets(payload) {
  return callBff('bootstrapSpeciesAssets', payload);
}

module.exports = {
  listSpeciesTemplates,
  ensureSpeciesTemplates,
  readSpeciesTemplates,
  cacheSpeciesTemplates,
  normalizeSpeciesConfigs,
  normalizeIndicatorDefinitions,
  resolveSpeciesLabel,
  pickSpeciesCode,
  buildSpeciesOptions,
  getEnabledSpeciesCodes,
  buildSpeciesOptionsFromTenantConfigs,
  pickTenantSpeciesCode,
  resolveIndicatorDefinition,
  resolveIndicatorLabel,
  buildIndicatorOptions,
  listTenantSpeciesConfigs,
  upsertTenantSpeciesConfig,
  listIndicators,
  upsertIndicator,
  listStages,
  upsertStage,
  listAlertRules,
  upsertAlertRule,
  bootstrapSpeciesAssets,
};

