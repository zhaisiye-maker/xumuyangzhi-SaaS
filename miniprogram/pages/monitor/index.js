const sessionService = require('../../services/session');
const farmService = require('../../services/farm');
const monitorService = require('../../services/monitor');
const tenantContext = require('../../utils/tenant-context');
const format = require('../../utils/format');
const { showError } = require('../../services/cloud');

const INDICATOR_OPTIONS = [
  { code: 'temperature', label: '温度' },
  { code: 'humidity', label: '湿度' },
  { code: 'feed_intake', label: '采食量' },
  { code: 'water_intake', label: '饮水量' },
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

function getIndicatorLabel(indicatorCode = '') {
  const matched = INDICATOR_OPTIONS.find((item) => item.code === indicatorCode);
  return matched ? matched.label : indicatorCode || '现场指标';
}

function getSpeciesLabel(speciesCode = '') {
  return SPECIES_LABEL_MAP[speciesCode] || speciesCode || '通用物种';
}

function getUnitLabel(unitId = '', units = []) {
  const matched = (units || []).find((item) => item._id === unitId);
  return matched ? matched.unitName || '当前单元' : '当前单元';
}

function getSourceLabel(source = '') {
  if (source === 'manual') return '人工录入';
  if (source === 'device') return '设备采集';
  return '自动采集';
}

function formatShortDate(value) {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function buildPulseRows(records = [], indicatorCode = '') {
  const filtered = indicatorCode
    ? records.filter((item) => item.indicatorCode === indicatorCode)
    : records;
  const selected = (filtered.length ? filtered : records).slice(0, 7).reverse();
  const max = Math.max(...selected.map((item) => Number(item.value) || 0), 1);

  return selected.map((item) => ({
    ...item,
    label: formatShortDate(item.ts),
    valueText: `${item.value}`,
    width: `${Math.max(18, Math.round(((Number(item.value) || 0) / max) * 100))}%`,
  }));
}

Page({
  data: {
    session: null,
    farms: [],
    farmLabels: [],
    currentFarmIndex: 0,
    context: {},
    summaryCards: [],
    latestMetrics: [],
    units: [],
    quickForm: {
      indicatorCode: 'temperature',
      value: '',
    },
    pulseRows: [],
    trendIndicatorLabel: getIndicatorLabel('temperature'),
    indicatorOptions: INDICATOR_OPTIONS,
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
      await this.loadOverview();
    } catch (error) {
      showError(error.message || '监控加载失败');
    }
  },

  async loadOverview() {
    const { context, farms, quickForm } = this.data;
    if (!context.tenantId) return;

    const result = await monitorService.getMonitorOverview({
      tenantId: context.tenantId,
      farmId: context.farmId,
    });
    const data = result.data || {};
    const units = data.units || [];
    const selectedUnitId = context.unitId || (units[0] && units[0]._id) || '';
    const nextContext = {
      ...context,
      unitId: selectedUnitId,
    };
    const latestMetrics = (data.latestMetrics || []).map((item) => ({
      ...item,
      indicatorLabel: getIndicatorLabel(item.indicatorCode),
      valueText: `${item.value}`,
      sourceLabel: getSourceLabel(item.source),
      speciesLabel: getSpeciesLabel(item.speciesCode),
      unitLabel: item.unitName || getUnitLabel(item.unitId, units),
      tsText: format.formatDate(item.ts),
    }));
    const pickerState = getFarmPickerState(farms, nextContext.farmId);
    const summaryCards = [
      { title: '在养单元', value: String((data.summary || {}).activeUnitCount || 0), unit: '个', trend: '按场区聚合' },
      { title: '存栏规模', value: String((data.summary || {}).quantityTotal || 0), unit: '头/羽/群', trend: '来自单元台账' },
      { title: '开放预警', value: String((data.summary || {}).openAlertCount || 0), unit: '条', trend: '超阈值自动触发' },
    ];

    tenantContext.persistContext(nextContext);
    this.setData({
      context: nextContext,
      farmLabels: pickerState.labels,
      currentFarmIndex: pickerState.currentIndex,
      summaryCards,
      latestMetrics,
      units,
      pulseRows: buildPulseRows(latestMetrics, quickForm.indicatorCode),
      trendIndicatorLabel: getIndicatorLabel(quickForm.indicatorCode),
    });
  },

  async handleFarmPickerChange(event) {
    const nextIndex = Number(event.detail.value || 0);
    const farm = this.data.farms[nextIndex];
    if (!farm) return;

    const context = { ...this.data.context, farmId: farm._id, unitId: '' };
    tenantContext.persistContext(context);
    this.setData({ context, currentFarmIndex: nextIndex });
    await this.loadOverview();
  },

  selectUnit(event) {
    const unitId = event.currentTarget.dataset.id;
    const context = { ...this.data.context, unitId };
    tenantContext.persistContext(context);
    this.setData({ context });
  },

  selectIndicator(event) {
    const indicatorCode = event.currentTarget.dataset.code;
    if (!indicatorCode) return;

    this.setData({
      'quickForm.indicatorCode': indicatorCode,
      pulseRows: buildPulseRows(this.data.latestMetrics, indicatorCode),
      trendIndicatorLabel: getIndicatorLabel(indicatorCode),
    });
  },

  handleQuickInput(event) {
    const { field } = event.currentTarget.dataset;
    this.setData({
      [`quickForm.${field}`]: event.detail.value,
    });
  },

  async submitMetric() {
    const { context, quickForm, units } = this.data;
    if (!units.length) {
      showError('请先在配置中心创建养殖单元');
      return;
    }

    if (!quickForm.value) {
      showError('请先填写监测值');
      return;
    }

    const unit = units.find((item) => item._id === context.unitId) || units[0];
    try {
      const result = await monitorService.writeMetricRecord({
        tenantId: context.tenantId,
        farmId: context.farmId,
        unitId: unit._id,
        speciesCode: unit.speciesCode,
        indicatorCode: quickForm.indicatorCode,
        value: Number(quickForm.value),
        source: 'manual',
      });
      const triggeredCount = ((result.data || {}).triggeredAlerts || []).length;
      wx.showToast({
        title: triggeredCount ? `触发${triggeredCount}条预警` : '监测已记录',
        icon: 'success',
      });
      this.setData({ 'quickForm.value': '' });
      await this.loadOverview();
    } catch (error) {
      showError(error.message || '写入失败');
    }
  },
});
