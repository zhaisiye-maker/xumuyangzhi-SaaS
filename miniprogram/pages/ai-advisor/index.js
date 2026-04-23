const sessionService = require('../../services/session');
const farmService = require('../../services/farm');
const aiService = require('../../services/ai');
const tenantContext = require('../../utils/tenant-context');
const permission = require('../../utils/permission');
const { showError } = require('../../services/cloud');

function getFarmPickerState(farms = [], farmId = '') {
  const farmLabels = farms.map((item) => item.farmName || item.displayName || '未命名场区');
  const currentFarmIndex = Math.max(farms.findIndex((item) => item._id === farmId), 0);
  return {
    farmLabels,
    currentFarmIndex,
    currentFarmLabel: farmLabels[currentFarmIndex] || '请选择场区',
  };
}

function normalizeWeatherSourceLabel(source = '') {
  if (source === 'weather') return '实时天气';
  if (source === 'profile') return '场区画像';
  if (source === 'manual') return '手工录入';
  return source || '系统评估';
}

function normalizeAdvisor(advisor = {}) {
  const weather = advisor.weather || {};
  const current = weather.current || {};
  const structuredAdvice = Array.isArray(advisor.structuredAdvice) ? advisor.structuredAdvice : [];
  return {
    ...advisor,
    riskLevel: advisor.riskLevel || 'LOW',
    riskScore: advisor.riskScore == null ? 0 : advisor.riskScore,
    generatedAt: advisor.generatedAt || '等待生成',
    weatherSource: normalizeWeatherSourceLabel(weather.source),
    weatherTemperature: current.temperature == null ? '--' : current.temperature,
    weatherHumidity: current.humidity == null ? '--' : current.humidity,
    weatherText: current.weatherText || '--',
    structuredAdvice,
    structuredAdviceCount: structuredAdvice.length,
  };
}

function normalizeRecords(records = []) {
  return records.map((item) => {
    const structuredAdvice = Array.isArray(item.structuredAdvice) ? item.structuredAdvice : [];
    return {
      ...item,
      riskLevel: item.riskLevel || 'LOW',
      riskScore: item.riskScore == null ? 0 : item.riskScore,
      generatedAt: item.generatedAt || '--',
      firstAdviceTitle: structuredAdvice[0] ? structuredAdvice[0].title || '暂无标题' : '暂无标题',
    };
  });
}

Page({
  data: {
    session: null,
    roleLabel: '技术员',
    farms: [],
    farmLabels: [],
    currentFarmIndex: 0,
    currentFarmLabel: '请选择场区',
    context: {},
    advisor: normalizeAdvisor(),
    records: [],
    aiText: '',
    aiDisplayText: '系统会根据当前风险和任务情况生成处置建议。',
    aiLoading: false,
    aiButtonLabel: '生成处置建议',
    aiSupported: false,
    aiStatusText: '未启用',
  },

  async onShow() {
    try {
      const session = await sessionService.fetchSession();
      const context = tenantContext.readContext();
      const tenantId = context.tenantId || session.currentTenantId;
      const farmsResult = await farmService.listFarms(tenantId, 'ACTIVE');
      const farms = farmsResult.data.items || [];
      const nextContext = {
        tenantId,
        farmId: context.farmId || (farms[0] && farms[0]._id) || '',
        unitId: context.unitId || '',
      };
      const aiSupported = !!(wx.cloud && wx.cloud.extend && wx.cloud.extend.AI);
      tenantContext.persistContext(nextContext);
      this.setData({
        session,
        roleLabel: permission.roleLabel(permission.getRole(session)),
        farms,
        context: nextContext,
        aiSupported,
        aiStatusText: aiSupported ? '已就绪' : '未启用',
        ...getFarmPickerState(farms, nextContext.farmId),
      });
      await this.loadAdvisor();
    } catch (error) {
      showError(error.message || 'AI 决策加载失败');
    }
  },

  async loadAdvisor() {
    const { context } = this.data;
    const [advisorResult, recordResult] = await Promise.all([
      aiService.generateDecisionAdvice({ tenantId: context.tenantId, farmId: context.farmId, unitId: context.unitId, useAi: false }),
      aiService.listAiAdviceRecords({ tenantId: context.tenantId, farmId: context.farmId, limit: 10 }),
    ]);
    this.setData({
      advisor: normalizeAdvisor(advisorResult.data || {}),
      records: normalizeRecords((recordResult.data || {}).items || []),
      aiText: '',
      aiDisplayText: '系统会根据当前风险和任务情况生成处置建议。',
    });
  },

  async handleFarmPickerChange(event) {
    const index = Number(event.detail.value || 0);
    const farm = this.data.farms[index];
    if (!farm) {
      return;
    }
    const context = { ...this.data.context, farmId: farm._id };
    tenantContext.persistContext(context);
    this.setData({
      context,
      currentFarmIndex: index,
      currentFarmLabel: this.data.farmLabels[index] || '请选择场区',
    });
    await this.loadAdvisor();
  },

  async refreshAdvisor() {
    try {
      await this.loadAdvisor();
      wx.showToast({ title: '已刷新', icon: 'success' });
    } catch (error) {
      showError(error.message || '刷新失败');
    }
  },

  async generateAiText() {
    if (!this.data.aiSupported) {
      showError('当前微信环境未启用 AI 能力');
      return;
    }
    const advisor = this.data.advisor || {};
    if (!advisor.aiPrompt) {
      showError('当前没有可用的研判上下文');
      return;
    }
    this.setData({ aiLoading: true, aiButtonLabel: '生成中' });
    try {
      const model = wx.cloud.extend.AI.createModel('hunyuan-exp');
      const res = await model.generateText({
        model: 'hunyuan-2.0-instruct-20251111',
        messages: [{ role: 'user', content: advisor.aiPrompt }],
      });
      const choices = Array.isArray(res && res.choices) ? res.choices : [];
      const firstChoice = choices[0] || {};
      const message = firstChoice.message || {};
      const aiText = message.content || '';
      this.setData({
        aiText,
        aiDisplayText: aiText || '系统会根据当前风险和任务情况生成处置建议。',
      });
    } catch (error) {
      showError(error.message || 'AI 生成失败');
    } finally {
      this.setData({ aiLoading: false, aiButtonLabel: '生成处置建议' });
    }
  },
});
