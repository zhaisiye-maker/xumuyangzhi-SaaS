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
  onLoad(options) {
    this.entryOptions = options || {};
  },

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
      await sessionService.bootstrapTenantPage(this, {
        pagePath: '/pages/ai-advisor/index',
        onPageReady: async (pageState) => {
          const aiSupported = !!(wx.cloud && wx.cloud.extend && wx.cloud.extend.AI);
          const safeContext = await this.resolveAdvisorContext(pageState.context, {
            session: pageState.session,
            farms: pageState.farms,
          });
          this.setData({
            session: pageState.session,
            roleLabel: permission.roleLabel(permission.getRole(pageState.session)),
            farms: pageState.farms,
            context: safeContext,
            aiSupported,
            aiStatusText: aiSupported ? 'AI 文案已就绪' : '仅支持结构化研判',
            ...getFarmPickerState(pageState.farms, safeContext.farmId),
          });
          await this.loadAdvisor();
        },
        onIntent: async (intent) => this.consumeMessageIntent(intent),
      });
    } catch (error) {
      showError(error.message || 'AI 决策加载失败');
    }
  },


  async resolveAdvisorContext(targetContext = this.data.context, options = {}) {
    const session = options.session || this.data.session;
    const farms = options.farms || this.data.farms;
    const farmScopedContext = tenantContext.resolveScopedContext(session, targetContext, {
      farms,
      autoSelectSingleFarm: true,
    });
    if (!farmScopedContext.tenantId || !farmScopedContext.farmId) {
      if (options.persist !== false) {
        tenantContext.persistContext(farmScopedContext);
      }
      return farmScopedContext;
    }

    const unitsResult = await farmService.listUnits({
      tenantId: farmScopedContext.tenantId,
      farmId: farmScopedContext.farmId,
      status: 'ACTIVE',
    });
    const units = (((unitsResult || {}).data || {}).items) || [];
    const finalContext = tenantContext.resolveScopedContext(session, farmScopedContext, {
      farms,
      units,
      autoSelectSingleFarm: true,
      autoSelectSingleUnit: true,
    });
    if (options.persist !== false) {
      tenantContext.persistContext(finalContext);
    }
    return finalContext;
  },

  async loadRecords(context = this.data.context) {
    const recordResult = await aiService.listAiAdviceRecords({ tenantId: context.tenantId, farmId: context.farmId, limit: 10 });
    this.setData({
      records: normalizeRecords((recordResult.data || {}).items || []),
    });
  },

  async loadAdvisor() {
    const { context, farms } = this.data;
    const safeContext = await this.resolveAdvisorContext(context);
    const contextChanged = safeContext.tenantId !== (context.tenantId || '')
      || safeContext.farmId !== (context.farmId || '')
      || safeContext.unitId !== (context.unitId || '');
    if (contextChanged) {
      this.setData({
        context: safeContext,
        ...getFarmPickerState(farms, safeContext.farmId),
      });
    }
    const advisorResult = await aiService.getDecisionContext({ tenantId: safeContext.tenantId, farmId: safeContext.farmId, unitId: safeContext.unitId });
    await this.loadRecords(safeContext);
    this.setData({
      advisor: normalizeAdvisor(advisorResult.data || {}),
      aiText: '',
      aiDisplayText: '当前展示的是实时研判预览，点击生成后才会保存记录并生成建议文案。',
    });
  },


  async consumeMessageIntent(intentPayload) {
    const intent = intentPayload || sessionService.consumePageIntent('/pages/ai-advisor/index', this.entryOptions);
    if (!intentPayload) {
      this.entryOptions = null;
    }
    if (!intent) {
      return;
    }

    const nextContext = tenantContext.resolveIntentContext(this.data.session, this.data.context, intent, {
      farms: this.data.farms,
      autoSelectSingleFarm: true,
    });
    const contextChanged = nextContext.tenantId !== (this.data.context.tenantId || '')
      || nextContext.farmId !== (this.data.context.farmId || '')
      || nextContext.unitId !== (this.data.context.unitId || '');
    if (contextChanged) {
      this.setData({
        context: nextContext,
        ...getFarmPickerState(this.data.farms, nextContext.farmId),
      });
      await this.loadAdvisor();
    }


    const { bizId } = intent;
    if (!bizId) {
      wx.showToast({ title: '已按消息上下文打开 AI 研判页面', icon: 'none' });
      return;
    }

    const records = this.data.records || [];
    const matchedIndex = records.findIndex((item) => item._id === bizId || item.recordId === bizId);
    if (matchedIndex < 0) {
      wx.showToast({ title: '目标研判记录不存在', icon: 'none' });
      return;
    }

    const matchedRecord = records[matchedIndex];
    const nextRecords = [matchedRecord].concat(records.filter((_, index) => index !== matchedIndex));
    this.setData({ records: nextRecords });
    wx.showToast({ title: '已定位到研判记录', icon: 'none' });
  },




  async handleFarmPickerChange(event) {
    const index = Number(event.detail.value || 0);
    const farm = this.data.farms[index];
    if (!farm) {
      return;
    }
    const context = tenantContext.switchFarm(this.data.context, farm._id);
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
    const { context, aiSupported, aiLoading } = this.data;
    if (aiLoading) {
      return;
    }

    if (!context.tenantId || !context.farmId) {
      showError('请先选择有效场区');
      return;
    }
    this.setData({ aiLoading: true, aiButtonLabel: '生成中' });
    try {
      const advisorResult = await aiService.generateDecisionAdvice({
        tenantId: context.tenantId,
        farmId: context.farmId,
        unitId: context.unitId,
      });
      const advisor = normalizeAdvisor(advisorResult.data || {});
      const nextData = {
        advisor,
        aiText: '',
        aiDisplayText: '结构化建议已保存，正在准备 AI 文案。',
      };

      if (aiSupported && advisor.aiPrompt) {
        const model = wx.cloud.extend.AI.createModel('hunyuan-exp');
        const res = await model.generateText({
          model: 'hunyuan-2.0-instruct-20251111',
          messages: [{ role: 'user', content: advisor.aiPrompt }],
        });
        const choices = Array.isArray(res && res.choices) ? res.choices : [];
        const firstChoice = choices[0] || {};
        const message = firstChoice.message || {};
        const aiText = message.content || '';
        nextData.aiText = aiText;
        nextData.aiDisplayText = aiText || '结构化建议已保存，可稍后再次生成文案。';
      } else {
        nextData.aiDisplayText = '结构化建议已保存；当前环境未启用 AI 文案生成。';
      }

      this.setData(nextData);
      await this.loadRecords();
      wx.showToast({ title: '建议已生成', icon: 'success' });

    } catch (error) {
      showError(error.message || 'AI 生成失败');
    } finally {
      this.setData({ aiLoading: false, aiButtonLabel: '生成处置建议' });
    }
  },

});
