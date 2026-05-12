const sessionService = require('../../services/session');
const metadataService = require('../../services/metadata');
const monitorService = require('../../services/monitor');
const tenantContext = require('../../utils/tenant-context');
const format = require('../../utils/format');
const { showError } = require('../../services/cloud');

function getFarmPickerState(farms = [], farmId = '') {
  const labels = farms.map((item) => item.farmName || item.unitName || '未命名场区');
  const matchedIndex = farms.findIndex((item) => item._id === farmId);
  return {
    labels,
    currentIndex: matchedIndex > -1 ? matchedIndex : 0,
  };
}

function getIndicatorLabel(indicatorCode = '', definitions = []) {
  return metadataService.resolveIndicatorLabel(indicatorCode, definitions);
}

function getSpeciesLabel(speciesCode = '', templates = []) {
  return metadataService.resolveSpeciesLabel(speciesCode, templates);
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

function buildRelevantIndicatorOptions(definitions = [], units = [], unitId = '', preferredCode = '') {
  const normalizedDefinitions = metadataService.normalizeIndicatorDefinitions(definitions)
    .filter((item) => item.enabled !== false);
  const selectedUnit = (units || []).find((item) => item._id === unitId) || null;
  const candidateSpeciesCodes = selectedUnit && selectedUnit.speciesCode
    ? [selectedUnit.speciesCode]
    : Array.from(new Set((units || []).map((item) => String(item.speciesCode || '').trim()).filter(Boolean)));

  let filteredDefinitions = normalizedDefinitions;
  if (candidateSpeciesCodes.length) {
    const allowedSpeciesCodes = new Set(candidateSpeciesCodes);
    const matchedDefinitions = normalizedDefinitions.filter((item) => !item.speciesCode || allowedSpeciesCodes.has(item.speciesCode));
    if (matchedDefinitions.length) {
      filteredDefinitions = matchedDefinitions;
    }
  }

  return metadataService.buildIndicatorOptions(filteredDefinitions, preferredCode).filter((item) => item.code);
}

function buildPulseRows(records = [], indicatorCode = '', unitId = '') {
  const unitScopedRecords = unitId
    ? records.filter((item) => item.unitId === unitId)
    : records;
  const indicatorScopedRecords = indicatorCode
    ? unitScopedRecords.filter((item) => item.indicatorCode === indicatorCode)
    : unitScopedRecords;
  const selected = (indicatorScopedRecords.length ? indicatorScopedRecords : (unitScopedRecords.length ? unitScopedRecords : records)).slice(0, 7).reverse();
  const max = Math.max(...selected.map((item) => Number(item.value) || 0), 1);

  return selected.map((item) => ({
    ...item,
    label: formatShortDate(item.ts),
    valueText: item.valueText || `${item.value}`,
    width: `${Math.max(18, Math.round(((Number(item.value) || 0) / max) * 100))}%`,
  }));
}

function resolveIndicatorState(definitions = [], units = [], unitId = '', latestMetrics = [], preferredCode = '') {
  const fallbackCode = String(preferredCode || ((latestMetrics[0] || {}).indicatorCode) || '').trim();
  const indicatorOptions = buildRelevantIndicatorOptions(definitions, units, unitId, fallbackCode);
  const optionCodeSet = new Set(indicatorOptions.map((item) => item.code));
  const indicatorCode = fallbackCode && (!indicatorOptions.length || optionCodeSet.has(fallbackCode))
    ? fallbackCode
    : ((indicatorOptions[0] && indicatorOptions[0].code) || fallbackCode);

  return {
    indicatorOptions,
    indicatorCode,
    trendIndicatorLabel: getIndicatorLabel(indicatorCode, definitions),
    pulseRows: buildPulseRows(latestMetrics, indicatorCode, unitId),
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
    summaryCards: [],
    latestMetrics: [],
    units: [],
    speciesTemplates: [],
    indicatorDefinitions: [],
    quickForm: {
      indicatorCode: '',
      value: '',
    },
    pulseRows: [],
    trendIndicatorLabel: '现场指标',
    indicatorOptions: [],
  },

  async onShow() {
    try {
      await sessionService.bootstrapTenantPage(this, {
        initOptions: { includeSpeciesTemplates: true },
        pagePath: '/pages/monitor/index',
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
          await this.loadOverview();
        },
        onIntent: async (intent) => this.consumeMessageIntent(intent),
      });
    } catch (error) {
      showError(error.message || '监控加载失败');
    }
  },

  async loadOverview() {
    const { context, farms, quickForm, speciesTemplates } = this.data;

    if (!context.tenantId) return;

    const [overviewResult, indicatorsResult] = await Promise.all([
      monitorService.getMonitorOverview({
        tenantId: context.tenantId,
        farmId: context.farmId,
      }),
      metadataService.listIndicators(context.tenantId),
    ]);
    const data = overviewResult.data || {};
    const units = data.units || [];
    const selectedUnitId = context.unitId || (units[0] && units[0]._id) || '';
    const nextContext = tenantContext.resolveUnitContext({
      ...context,
      unitId: selectedUnitId,
    }, units);
    const indicatorDefinitions = ((indicatorsResult.data || {}).items || []).filter((item) => item.enabled !== false);

    const latestMetrics = (data.latestMetrics || []).map((item) => {
      const indicatorDefinition = metadataService.resolveIndicatorDefinition(item.indicatorCode, indicatorDefinitions);
      const indicatorUnit = (indicatorDefinition && indicatorDefinition.unit) || '';
      return {
        ...item,
        indicatorLabel: getIndicatorLabel(item.indicatorCode, indicatorDefinitions),
        valueText: indicatorUnit ? `${item.value}${indicatorUnit}` : `${item.value}`,
        sourceLabel: getSourceLabel(item.source),
        speciesLabel: getSpeciesLabel(item.speciesCode, speciesTemplates),
        unitLabel: item.unitName || getUnitLabel(item.unitId, units),
        tsText: format.formatDate(item.ts),
      };
    });
    const pickerState = getFarmPickerState(farms, nextContext.farmId);
    const indicatorState = resolveIndicatorState(
      indicatorDefinitions,
      units,
      nextContext.unitId,
      latestMetrics,
      quickForm.indicatorCode,
    );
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
      indicatorDefinitions,
      indicatorOptions: indicatorState.indicatorOptions,
      'quickForm.indicatorCode': indicatorState.indicatorCode,
      pulseRows: indicatorState.pulseRows,
      trendIndicatorLabel: indicatorState.trendIndicatorLabel,
    });
  },

  async consumeMessageIntent() {
    const intent = sessionService.consumePageIntent('/pages/monitor/index', this.entryOptions);
    this.entryOptions = null;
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
      this.setData({ context: nextContext });
      await this.loadOverview();
    }


    const targetUnit = intent.unitId ? (this.data.units || []).find((item) => item._id === intent.unitId) : null;
    wx.showToast({
      title: targetUnit ? `已定位到${targetUnit.unitName || '目标单元'}` : '已按消息上下文打开监控页',
      icon: 'none',
    });
  },

  async handleFarmPickerChange(event) {

    const nextIndex = Number(event.detail.value || 0);
    const farm = this.data.farms[nextIndex];
    if (!farm) return;

    const context = tenantContext.switchFarm(this.data.context, farm._id);

    tenantContext.persistContext(context);
    this.setData({ context, currentFarmIndex: nextIndex });
    await this.loadOverview();
  },

  selectUnit(event) {
    const unitId = event.currentTarget.dataset.id;
    const context = { ...this.data.context, unitId };
    const indicatorState = resolveIndicatorState(
      this.data.indicatorDefinitions,
      this.data.units,
      unitId,
      this.data.latestMetrics,
      this.data.quickForm.indicatorCode,
    );
    tenantContext.persistContext(context);
    this.setData({
      context,
      indicatorOptions: indicatorState.indicatorOptions,
      'quickForm.indicatorCode': indicatorState.indicatorCode,
      pulseRows: indicatorState.pulseRows,
      trendIndicatorLabel: indicatorState.trendIndicatorLabel,
    });
  },

  selectIndicator(event) {
    const indicatorCode = event.currentTarget.dataset.code;
    if (!indicatorCode) return;

    this.setData({
      'quickForm.indicatorCode': indicatorCode,
      pulseRows: buildPulseRows(this.data.latestMetrics, indicatorCode, this.data.context.unitId),
      trendIndicatorLabel: getIndicatorLabel(indicatorCode, this.data.indicatorDefinitions),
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

    if (!quickForm.indicatorCode) {
      showError('请先在配置中心维护监测指标');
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
