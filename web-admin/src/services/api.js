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
  const result = await callCloudFunction('authSession');
  return unwrapFunctionResult(result, '会话初始化失败');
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

export async function bootstrapSpeciesAssets(payload) {
  return callBff('bootstrapSpeciesAssets', payload);
}

export async function getTenantProfile(tenantId) {
  return callBff('getTenantProfile', { tenantId });
}

export async function listMyTasks({ tenantId, farmId, status } = {}) {
  return callBff('listMyTasks', { tenantId, farmId, status });
}

export async function listFarms({ tenantId, status = 'ACTIVE' }) {
  return callBff('listFarms', { tenantId, status });
}

export async function getAlertSummary({ tenantId, farmId } = {}) {
  return callBff('getAlertSummary', { tenantId, farmId });
}

export async function getProfitOverview({ tenantId, farmId, limit = 1 } = {}) {
  return callBff('getProfitOverview', { tenantId, farmId, limit });
}

export async function getPlatformOverview(payload = {}) {
  return callBff('getPlatformOverview', payload);
}

export async function switchTenant(tenantId) {
  return callBff('switchTenant', { tenantId });
}


