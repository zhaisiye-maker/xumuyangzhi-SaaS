const { COLLECTIONS, addDoc, listDocs, safeGet } = require('../lib/db');

const { ensureFarmScope, ensureTenantReadAccess, ensureUnitScope } = require('../lib/tenant-guard');
const { assert, pickPagination, requireFields, sanitizeText } = require('../lib/validator');

function filterByUnitScope(items = [], membership = {}) {
  const scopedUnitIds = Array.isArray(membership.unitIds) ? membership.unitIds.filter(Boolean) : [];
  if (membership.role === 'OWNER' || !scopedUnitIds.length) {
    return items;
  }
  return items.filter((item) => scopedUnitIds.includes(item.unitId));
}


function normalizeNumber(value) {
  return Number(value) || 0;
}

function buildMetricMap(records = []) {
  return records.reduce((result, item) => {
    if (!result[item.indicatorCode]) {
      result[item.indicatorCode] = item;
    }
    return result;
  }, {});
}

function buildRiskProfile(context) {
  let riskScore = 20;
  const advice = [];
  const weather = context.weather || {};
  const metrics = context.metrics || {};
  const alerts = context.alerts || [];
  const tasks = context.tasks || [];
  const profit = context.profit || {};

  const weatherTemperature = normalizeNumber(weather.current && weather.current.temperature);
  const weatherHumidity = normalizeNumber(weather.current && weather.current.humidity);
  const temperature = normalizeNumber((metrics.temperature || {}).value);
  const humidity = normalizeNumber((metrics.humidity || {}).value);
  const feedIntake = normalizeNumber((metrics.feed_intake || {}).value);
  const waterIntake = normalizeNumber((metrics.water_intake || {}).value);
  const openHighAlerts = alerts.filter((item) => item.status === 'OPEN' && item.severity === 'HIGH').length;
  const overdueTasks = tasks.filter((item) => item.status !== 'DONE' && item.status !== 'CLOSED' && item.dueAt && new Date(item.dueAt).getTime() < Date.now()).length;

  if (weatherTemperature >= 31 || temperature >= 31) {
    riskScore += 22;
    advice.push({
      code: 'HIGH_TEMPERATURE',
      title: '高温应激风险',
      reason: `场外温度 ${weatherTemperature || temperature}℃，圈舍温度偏高。`,
      action: '优先检查通风、水帘和饮水系统，必要时调整巡检频率。',
    });
  }

  if (weatherHumidity >= 80 || humidity >= 78) {
    riskScore += 18;
    advice.push({
      code: 'HIGH_HUMIDITY',
      title: '湿度堆积风险',
      reason: `当前湿度 ${weatherHumidity || humidity}% ，容易引发垫料和呼吸道问题。`,
      action: '安排除湿、清理潮湿垫料，并复核氨气与通风情况。',
    });
  }

  if (feedIntake > 0 && feedIntake < 20) {
    riskScore += 12;
    advice.push({
      code: 'LOW_FEED_INTAKE',
      title: '采食下降',
      reason: `最近采食量 ${feedIntake}，低于常见巡检预期。`,
      action: '核对料线、饮水和密度变化，必要时检查体况与疾病迹象。',
    });
  }

  if (waterIntake > 0 && waterIntake < 15) {
    riskScore += 10;
    advice.push({
      code: 'LOW_WATER_INTAKE',
      title: '饮水波动',
      reason: `最近饮水量 ${waterIntake}，建议结合温度与采食一起判断。`,
      action: '检查水压、水线堵塞与应激源，并记录复测结果。',
    });
  }

  if (openHighAlerts) {
    riskScore += openHighAlerts * 9;
    advice.push({
      code: 'OPEN_HIGH_ALERTS',
      title: '高风险预警未闭环',
      reason: `当前仍有 ${openHighAlerts} 条高风险预警处于开放状态。`,
      action: '请优先完成高风险预警核查，并同步更新任务状态。',
    });
  }

  if (overdueTasks) {
    riskScore += overdueTasks * 6;
    advice.push({
      code: 'OVERDUE_TASKS',
      title: '处置任务滞后',
      reason: `当前存在 ${overdueTasks} 条超时任务，闭环效率偏慢。`,
      action: '建议场长按单元重新分配处置责任，并在工作台跟进闭环时间。',
    });
  }

  if (normalizeNumber(profit.estimatedProfit) < 0) {
    riskScore += 8;
    advice.push({
      code: 'NEGATIVE_PROFIT',
      title: '经营压力抬升',
      reason: `最近利润快照为 ${normalizeNumber(profit.estimatedProfit)} 元。`,
      action: '建议同步检查高成本项、行情波动与存栏结构。',
    });
  }

  const riskLevel = riskScore >= 75 ? 'HIGH' : (riskScore >= 45 ? 'MEDIUM' : 'LOW');
  if (!advice.length) {
    advice.push({
      code: 'STABLE_STATUS',
      title: '当前状态平稳',
      reason: '核心指标与任务状态暂未出现明显异常。',
      action: '保持当前巡检节奏，并继续关注天气与采食变化。',
    });
  }

  return {
    riskScore: Math.min(100, riskScore),
    riskLevel,
    structuredAdvice: advice,
  };
}

function buildAiPrompt(context, profile) {
  const weather = context.weather || {};
  const metrics = context.metrics || {};
  const metricLines = Object.keys(metrics).map((key) => {
    const item = metrics[key] || {};
    return `${key}: ${item.value || '--'} (${item.ts || '--'})`;
  });
  const adviceLines = (profile.structuredAdvice || []).map((item, index) => `${index + 1}. ${item.title}：${item.reason}；建议：${item.action}`);
  return [
    '你是养殖经营顾问，请基于以下结构化信息输出中文建议。',
    `风险等级：${profile.riskLevel}，风险分：${profile.riskScore}`,
    `天气：${JSON.stringify(weather.current || {})}`,
    `指标：${metricLines.join('；')}`,
    `预警数：${(context.alerts || []).length}，任务数：${(context.tasks || []).length}`,
    `利润快照：${JSON.stringify(context.profit || {})}`,
    `结构化建议：${adviceLines.join('；')}`,
    '请输出两段内容：先给一句总判断，再给 3 条执行建议。',
  ].join('\n');
}

async function loadDecisionContext(payload, membership) {
  const [weatherSnapshots, metricRecords, alerts, tasks, profits] = await Promise.all([
    listDocs(COLLECTIONS.weatherSnapshots, { tenantId: payload.tenantId, farmId: payload.farmId }, { orderByField: 'observeAt', orderByDirection: 'desc', limit: 1 }),
    listDocs(COLLECTIONS.metricRecords, { tenantId: payload.tenantId, farmId: payload.farmId }, { orderByField: 'ts', orderByDirection: 'desc', limit: 40 }),
    listDocs(COLLECTIONS.alerts, { tenantId: payload.tenantId, farmId: payload.farmId }, { orderByField: 'createdAt', orderByDirection: 'desc', limit: 20 }),
    listDocs(COLLECTIONS.tasks, { tenantId: payload.tenantId, farmId: payload.farmId }, { orderByField: 'dueAt', orderByDirection: 'asc', limit: 20 }),
    listDocs(COLLECTIONS.profitSnapshots, { tenantId: payload.tenantId, farmId: payload.farmId }, { orderByField: 'snapshotDate', orderByDirection: 'desc', limit: 1 }),
  ]);
  const scopedMetricRecords = filterByUnitScope(metricRecords, membership);
  const scopedAlerts = filterByUnitScope(alerts, membership);
  const scopedTasks = filterByUnitScope(tasks, membership);
  const metrics = buildMetricMap(payload.unitId ? scopedMetricRecords.filter((item) => item.unitId === payload.unitId) : scopedMetricRecords);
  return {
    membership,
    weather: weatherSnapshots[0] || null,
    metrics,
    alerts: payload.unitId ? scopedAlerts.filter((item) => item.unitId === payload.unitId) : scopedAlerts,
    tasks: payload.unitId ? scopedTasks.filter((item) => item.unitId === payload.unitId) : scopedTasks,
    profit: profits[0] || null,
    generatedAt: new Date().toISOString(),
  };
}


function buildDecisionResult(context) {
  const profile = buildRiskProfile(context);
  return {
    ...context,
    ...profile,
    aiPrompt: buildAiPrompt(context, profile),
  };
}

async function assertUnitScopeConsistency(payload = {}) {
  if (!payload.unitId) {
    return null;
  }
  const unit = await safeGet(COLLECTIONS.breedingUnits, payload.unitId);
  assert(unit, 'NOT_FOUND', '养殖单元不存在');
  assert(unit.tenantId === payload.tenantId, 'BAD_REQUEST', '养殖单元与当前租户不匹配');
  if (payload.farmId) {
    assert(unit.farmId === payload.farmId, 'BAD_REQUEST', '养殖单元与当前场区不匹配');
  }
  return unit;
}

async function getDecisionContext({ session, payload }) {

  requireFields(payload, ['tenantId', 'farmId']);
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);
  if (payload.unitId) {
    ensureUnitScope(membership, payload.unitId);
    await assertUnitScopeConsistency(payload);
  }
  const context = await loadDecisionContext(payload, membership);
  return buildDecisionResult(context);
}



async function generateDecisionAdvice({ session, payload }) {
  requireFields(payload, ['tenantId', 'farmId']);
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  ensureFarmScope(membership, payload.farmId);
  if (payload.unitId) {
    ensureUnitScope(membership, payload.unitId);
    await assertUnitScopeConsistency(payload);
  }
  const context = await loadDecisionContext(payload, membership);

  const result = buildDecisionResult(context);

  const record = await addDoc(COLLECTIONS.aiAdviceRecords, {
    tenantId: payload.tenantId,
    farmId: payload.farmId,
    unitId: payload.unitId || '',
    speciesCode: sanitizeText(payload.speciesCode),
    scene: sanitizeText(payload.scene, 'MONITOR'),
    riskScore: result.riskScore,
    riskLevel: result.riskLevel,
    structuredAdvice: result.structuredAdvice,
    weatherSnapshotId: context.weather ? context.weather._id : '',
    latestProfitId: context.profit ? context.profit._id : '',
    generatedBy: session.openid,
    generatedAt: context.generatedAt,
  });

  return {
    ...result,
    record,
  };
}


async function listAiAdviceRecords({ session, payload }) {
  requireFields(payload, ['tenantId']);
  const membership = ensureTenantReadAccess(session, 'TECHNICIAN', payload.tenantId);
  if (payload.farmId) {
    ensureFarmScope(membership, payload.farmId);
  }
  if (payload.unitId) {
    ensureUnitScope(membership, payload.unitId);
    await assertUnitScopeConsistency(payload);
  }
  const where = { tenantId: payload.tenantId };

  if (payload.farmId) {
    where.farmId = payload.farmId;
  }
  if (payload.unitId) {
    where.unitId = payload.unitId;
  }
  const items = await listDocs(COLLECTIONS.aiAdviceRecords, where, {
    ...pickPagination(payload),
    orderByField: 'generatedAt',
    orderByDirection: 'desc',
  });
  return { items: filterByUnitScope(items, membership) };
}


module.exports = {
  getDecisionContext,
  generateDecisionAdvice,
  listAiAdviceRecords,
};
