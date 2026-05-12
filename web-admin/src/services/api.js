import { callCloudFunction } from './cloudbase';

function unwrapFunctionResult(result, fallback) {
  if (!result || result.success === false) {
    throw new Error(result?.message || fallback);
  }
  return result?.data ?? result;
}

async function callBff(action, payload = {}) {
  const result = await callCloudFunction('bff', { action, payload });
  return unwrapFunctionResult(result, '业务请求失败');
}

export async function fetchSession() {
  return callBff('getSession');
}


export async function listSpeciesTemplates() {
  const result = await callBff('listSpeciesTemplates');
  return result.items || [];
}

export async function createTenant(payload) {
  return callBff('createTenant', payload);
}

export async function createFarm(payload) {
  return callBff('createFarm', payload);
}

export async function updateFarm(payload) {
  return callBff('updateFarm', payload);
}

export async function createUnit(payload) {
  return callBff('createUnit', payload);
}

export async function updateUnit(payload) {
  return callBff('updateUnit', payload);
}

export async function bootstrapSpeciesAssets(payload) {
  return callBff('bootstrapSpeciesAssets', payload);
}

export async function getTenantProfile(tenantId) {
  return callBff('getTenantProfile', { tenantId });
}

export async function listMyTasks({ tenantId, farmId, status } = {}) {
  return callBff('listMyTasks', { tenantId, farmId, status });
}

export async function listFarms({ tenantId, status = 'ACTIVE' } = {}) {
  return callBff('listFarms', { tenantId, status });
}

export async function listUnits({ tenantId, farmId, status, limit = 100 } = {}) {
  return callBff('listUnits', { tenantId, farmId, status, limit });
}

export async function getMonitorOverview({ tenantId, farmId } = {}) {
  return callBff('getMonitorOverview', { tenantId, farmId });
}

export async function listMetricRecords({ tenantId, farmId, unitId, speciesCode, indicatorCode, source, limit = 50 } = {}) {
  return callBff('listMetricRecords', { tenantId, farmId, unitId, speciesCode, indicatorCode, source, limit });
}

export async function writeMetricRecord(payload) {
  return callBff('writeMetricRecord', payload);
}

export async function listAlerts({ tenantId, farmId, unitId, speciesCode, status = 'OPEN', severity, source, ruleId, limit = 100 } = {}) {
  return callBff('listAlerts', { tenantId, farmId, unitId, speciesCode, status, severity, source, ruleId, limit });
}


export async function createAlert(payload) {
  return callBff('createAlert', payload);
}

export async function updateAlertStatus(payload) {
  return callBff('updateAlertStatus', payload);
}

export async function getAlertSummary({ tenantId, farmId } = {}) {
  return callBff('getAlertSummary', { tenantId, farmId });
}

export async function listCostLedger({ tenantId, farmId, speciesCode, costType, bizDate, limit = 20 } = {}) {
  return callBff('listCostLedger', { tenantId, farmId, speciesCode, costType, bizDate, limit });
}

export async function writeCostLedger(payload) {
  return callBff('writeCostLedger', payload);
}

export async function listMarketPrices({ tenantId, speciesCode, priceDate, source, limit = 20 } = {}) {
  return callBff('listMarketPrices', { tenantId, speciesCode, priceDate, source, limit });
}

export async function writeMarketPrice(payload) {
  return callBff('writeMarketPrice', payload);
}

export async function generateProfitSnapshot(payload) {
  return callBff('generateProfitSnapshot', payload);
}

export async function getProfitOverview({ tenantId, farmId, speciesCode, limit = 20 } = {}) {
  return callBff('getProfitOverview', { tenantId, farmId, speciesCode, limit });
}

export async function getRoleDashboard({ tenantId, farmId, dateType = 'week', endDate, indicatorCode } = {}) {
  return callBff('getRoleDashboard', { tenantId, farmId, dateType, endDate, indicatorCode });
}

export async function getFarmReport({ tenantId, farmId, dateType = 'week', endDate, indicatorCode } = {}) {
  return callBff('getFarmReport', { tenantId, farmId, dateType, endDate, indicatorCode });
}

export async function getTenantReport({ tenantId, dateType = 'week', endDate, indicatorCode } = {}) {
  return callBff('getTenantReport', { tenantId, dateType, endDate, indicatorCode });
}

export async function listSubordinateTasks({ tenantId, farmId, status, limit = 20 } = {}) {
  return callBff('listSubordinateTasks', { tenantId, farmId, status, limit });
}

export async function listTenantSpeciesConfigs(tenantId) {
  return callBff('listTenantSpeciesConfigs', { tenantId, limit: 50 });
}

export async function upsertTenantSpeciesConfig(payload) {
  return callBff('upsertTenantSpeciesConfig', payload);
}

export async function listIndicators({ tenantId, speciesCode, groupCode, limit = 100 } = {}) {
  return callBff('listIndicators', { tenantId, speciesCode, groupCode, limit });
}

export async function upsertIndicator(payload) {
  return callBff('upsertIndicator', payload);
}

export async function listStages({ tenantId, speciesCode, limit = 100 } = {}) {
  return callBff('listStages', { tenantId, speciesCode, limit });
}

export async function upsertStage(payload) {
  return callBff('upsertStage', payload);
}

export async function listAlertRules({ tenantId, farmId, limit = 100 } = {}) {
  return callBff('listAlertRules', { tenantId, farmId, limit });
}

export async function upsertAlertRule(payload) {
  return callBff('upsertAlertRule', payload);
}

export async function getPlatformOverview(payload = {}) {
  return callBff('getPlatformOverview', payload);
}

export async function getPlatformGovernance(payload = {}) {
  return callBff('getPlatformGovernance', payload);
}

export async function getPlatformTenantAuditLogs({ tenantId, limit = 12 } = {}) {
  return callBff('getPlatformTenantAuditLogs', { tenantId, limit });
}

export async function listMessageDeliveryLogs({ tenantId, limit = 20 } = {}) {
  return callBff('listMessageDeliveryLogs', { tenantId, limit });
}

export async function getSystemStatus({ tenantId } = {}) {
  return callBff('getSystemStatus', { tenantId });
}

export async function switchTenant(tenantId) {
  return callBff('switchTenant', { tenantId });
}

export async function searchUsers({ tenantId, keyword = '', limit = 12, excludeJoined = true } = {}) {
  return callBff('searchUsers', { tenantId, keyword, limit, excludeJoined });
}

export async function updateMyProfile(payload) {
  return callBff('updateMyProfile', payload);
}

export async function listTenantAuditLogs({ tenantId, limit = 20 } = {}) {
  return callBff('listTenantAuditLogs', { tenantId, limit });
}

export async function listMembers(tenantId) {
  return callBff('listMembers', { tenantId });
}

export async function upsertMember(payload) {
  return callBff('upsertMember', payload);
}

export async function removeMember(payload) {
  return callBff('removeMember', payload);
}
