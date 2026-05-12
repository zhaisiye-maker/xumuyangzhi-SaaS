const sessionService = require('../../services/session');
const alertsService = require('../../services/alerts');
const metadataService = require('../../services/metadata');
const tenantContext = require('../../utils/tenant-context');
const format = require('../../utils/format');
const { showError } = require('../../services/cloud');

const SEVERITY_OPTIONS = [
  { code: 'ALL', label: '全部' },
  { code: 'HIGH', label: '高风险' },
  { code: 'MEDIUM', label: '中风险' },
  { code: 'LOW', label: '低风险' },
];

function getFarmPickerState(farms = [], farmId = '') {
  const labels = farms.map((item) => item.farmName || item.unitName || '未命名场区');
  const matchedIndex = farms.findIndex((item) => item._id === farmId);
  return {
    labels,
    currentIndex: matchedIndex > -1 ? matchedIndex : 0,
  };
}

function normalizeSourceLabel(source) {
  if (source === 'manual') return '人工补录';
  if (!source || source === 'rule') return '规则触发';
  return source;
}

function getSpeciesLabel(speciesCode = '', templates = []) {
  return metadataService.resolveSpeciesLabel(speciesCode, templates);
}

function normalizeAlertItem(item = {}, templates = []) {
  const latestMetricValue = item.latestMetricValue;
  return {
    ...item,
    severityLabel: format.severityLabel(item.severity),
    statusLabel: item.status === 'CLOSED' ? '已处理' : '待处理',
    timeText: format.formatDate(item.latestMetricAt || item.updatedAt || item.createdAt),
    sourceLabel: normalizeSourceLabel(item.source),
    latestMetricText: latestMetricValue === 0 || latestMetricValue ? `${latestMetricValue}` : '',
    speciesText: getSpeciesLabel(item.speciesCode, templates),
    unitText: item.unitName || '未绑定单元',
  };
}

Page({
  onLoad(options) {
    this.entryOptions = options || {};
  },

  data: {

    session: null,
    farms: [],
    farmLabels: [],
    currentFarmIndex: 0,
    context: {},
    speciesTemplates: [],
    summary: {},
    alerts: [],
    filteredAlerts: [],
    activeSeverity: 'ALL',
    severityOptions: SEVERITY_OPTIONS,
  },

  async onShow() {
    try {
      await sessionService.bootstrapTenantPage(this, {
        initOptions: { includeSpeciesTemplates: true },
        pagePath: '/pages/alerts/index',
        onPageReady: async (pageState) => {
          const pickerState = getFarmPickerState(pageState.farms, pageState.context.farmId);
          this.setData({
            session: pageState.session,
            farms: pageState.farms,
            farmLabels: pickerState.labels,
            currentFarmIndex: pickerState.currentIndex,
            context: pageState.context,
            speciesTemplates: pageState.speciesTemplates,
          });
          await this.loadAlerts();
        },
        onIntent: async (intent) => this.consumeMessageIntent(intent),
      });
    } catch (error) {
      showError(error.message || '预警中心加载失败');
    }
  },


  async loadAlerts() {
    const { context, farms, activeSeverity, speciesTemplates } = this.data;

    const [summaryResult, listResult] = await Promise.all([
      alertsService.getAlertSummary({ tenantId: context.tenantId, farmId: context.farmId }),
      alertsService.listAlerts({ tenantId: context.tenantId, farmId: context.farmId, status: 'OPEN', limit: 50 }),
    ]);

    const alerts = (listResult.data.items || []).map((item) => normalizeAlertItem(item, speciesTemplates));
    const pickerState = getFarmPickerState(farms, context.farmId);

    this.setData({
      summary: summaryResult.data.summary || {},
      alerts,
      farmLabels: pickerState.labels,
      currentFarmIndex: pickerState.currentIndex,
    });
    this.applyAlertFilter(activeSeverity, alerts);
  },

  async consumeMessageIntent(intentPayload) {
    const intent = intentPayload || sessionService.consumePageIntent('/pages/alerts/index', this.entryOptions);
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
    const contextChanged = nextContext.tenantId !== (this.data.context.tenantId || '') || nextContext.farmId !== (this.data.context.farmId || '');
    if (contextChanged) {
      tenantContext.persistContext(nextContext);
      const pickerState = getFarmPickerState(this.data.farms, nextContext.farmId);
      this.setData({
        context: nextContext,
        farmLabels: pickerState.labels,
        currentFarmIndex: pickerState.currentIndex,
      });
      await this.loadAlerts();
    }


    const { bizId } = intent;
    if (!bizId) {
      wx.showToast({ title: '已按消息上下文打开预警页面', icon: 'none' });
      return;
    }

    const alerts = this.data.alerts || [];
    const matchedIndex = alerts.findIndex((item) => item._id === bizId || item.alertId === bizId);
    if (matchedIndex < 0) {
      wx.showToast({ title: '目标预警已关闭或不存在', icon: 'none' });
      return;
    }

    const matchedAlert = alerts[matchedIndex];
    const nextAlerts = [matchedAlert].concat(alerts.filter((_, index) => index !== matchedIndex));
    this.setData({ alerts: nextAlerts });
    this.applyAlertFilter('ALL', nextAlerts);
    wx.showToast({ title: '已定位到预警', icon: 'none' });
  },



  applyAlertFilter(activeSeverity = this.data.activeSeverity, alerts = this.data.alerts) {
    const filteredAlerts = activeSeverity === 'ALL'
      ? alerts
      : alerts.filter((item) => item.severity === activeSeverity);

    this.setData({
      activeSeverity,
      filteredAlerts,
    });
  },

  async handleFarmPickerChange(event) {
    const nextIndex = Number(event.detail.value || 0);
    const farm = this.data.farms[nextIndex];
    if (!farm) return;

    const context = tenantContext.switchFarm(this.data.context, farm._id);

    tenantContext.persistContext(context);
    this.setData({ context, currentFarmIndex: nextIndex });
    await this.loadAlerts();
  },

  selectSeverity(event) {
    const { code } = event.currentTarget.dataset;
    if (!code) return;
    this.applyAlertFilter(code);
  },

  async handleCloseTap(event) {
    const { id } = event.currentTarget.dataset;
    if (!id) return;

    try {
      await alertsService.updateAlertStatus({
        alertId: id,
        status: 'CLOSED',
        note: '已在移动端完成闭环',
      });
      wx.showToast({ title: '已完成处理', icon: 'success' });
      await this.loadAlerts();
    } catch (error) {
      showError(error.message || '闭环失败');
    }
  },
});
