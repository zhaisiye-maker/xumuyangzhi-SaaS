const { callBff } = require('./cloud');

function listSpeciesTemplates() {
  return callBff('listSpeciesTemplates', { status: 'ACTIVE', limit: 30 });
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
