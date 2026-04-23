const sessionService = require('../../services/session');
const alertsService = require('../../services/alerts');
const farmService = require('../../services/farm');
const tenantContext = require('../../utils/tenant-context');
const format = require('../../utils/format');
const { showError } = require('../../services/cloud');

const SEVERITY_OPTIONS = [
  { code: 'ALL', label: '全部' },
  { code: 'HIGH', label: '高风险' },
  { code: 'MEDIUM', label: '中风险' },
  { code: 'LOW', label: '低风险' },
];

const SPECIES_LABEL_MAP = {
  pig: '猪',
  cattle: '牛',
  sheep: '羊',
  poultry: '鸡',
  shrimp: '虾',
  fish: '鱼',
};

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

function getSpeciesLabel(speciesCode = '') {
  return SPECIES_LABEL_MAP[speciesCode] || speciesCode || '通用物种';
}

function normalizeAlertItem(item = {}) {
  const latestMetricValue = item.latestMetricValue;
  return {
    ...item,
    severityLabel: format.severityLabel(item.severity),
    statusLabel: item.status === 'CLOSED' ? '已处理' : '待处理',
    timeText: format.formatDate(item.latestMetricAt || item.updatedAt || item.createdAt),
    sourceLabel: normalizeSourceLabel(item.source),
    latestMetricText: latestMetricValue === 0 || latestMetricValue ? `${latestMetricValue}` : '',
    speciesText: getSpeciesLabel(item.speciesCode),
    unitText: item.unitName || '未绑定单元',
  };
}

Page({
  data: {
    session: null,
    farms: [],
    farmLabels: [],
    currentFarmIndex: 0,
    context: {},
    summary: {},
    alerts: [],
    filteredAlerts: [],
    activeSeverity: 'ALL',
    severityOptions: SEVERITY_OPTIONS,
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
      const pickerState = getFarmPickerState(farms, nextContext.farmId);
      tenantContext.persistContext(nextContext);
      this.setData({
        session,
        farms,
        farmLabels: pickerState.labels,
        currentFarmIndex: pickerState.currentIndex,
        context: nextContext,
      });
      await this.loadAlerts();
    } catch (error) {
      showError(error.message || '预警中心加载失败');
    }
  },

  async loadAlerts() {
    const { context, farms, activeSeverity } = this.data;
    const [summaryResult, listResult] = await Promise.all([
      alertsService.getAlertSummary({ tenantId: context.tenantId, farmId: context.farmId }),
      alertsService.listAlerts({ tenantId: context.tenantId, farmId: context.farmId, status: 'OPEN', limit: 50 }),
    ]);

    const alerts = (listResult.data.items || []).map(normalizeAlertItem);
    const pickerState = getFarmPickerState(farms, context.farmId);

    this.setData({
      summary: summaryResult.data.summary || {},
      alerts,
      farmLabels: pickerState.labels,
      currentFarmIndex: pickerState.currentIndex,
    });
    this.applyAlertFilter(activeSeverity, alerts);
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

    const context = { ...this.data.context, farmId: farm._id };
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
