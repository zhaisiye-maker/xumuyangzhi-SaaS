const sessionService = require('../../services/session');
const metadataService = require('../../services/metadata');
const reportingService = require('../../services/reporting');
const tenantContext = require('../../utils/tenant-context');
const permission = require('../../utils/permission');
const { showError } = require('../../services/cloud');

const RANGE_OPTIONS = [
  { code: 'week', label: '近7天' },
  { code: 'month', label: '近30天' },
];

function formatPercent(value) {
  return `${Math.round((Number(value) || 0) * 100)}%`;
}

function decorateRangeOptions(activeRange) {
  return RANGE_OPTIONS.map((item) => ({
    ...item,
    activeClass: item.code === activeRange ? 'range-chip--active' : '',
  }));
}

function decorateIndicatorOptions(items = [], activeIndicatorCode = '') {
  return items.map((item) => ({
    ...item,
    activeClass: item.code === activeIndicatorCode ? 'indicator-chip--active' : '',
  }));
}

function getFarmPickerState(farms = [], farmId = '') {
  const farmLabels = farms.map((item) => item.farmName || item.displayName || '未命名场区');
  const currentFarmIndex = Math.max(farms.findIndex((item) => item._id === farmId), 0);
  return {
    farmLabels,
    currentFarmIndex,
    currentFarmLabel: farmLabels[currentFarmIndex] || '请选择场区',
    farmHintText: farms.length ? '点按切换场区' : '暂无场区',
  };
}

function normalizeDashboard(dashboard = {}) {
  const summary = dashboard.summary || {};
  const charts = dashboard.charts || {};
  return {
    ...dashboard,
    summary: {
      ...summary,
      openAlertCount: summary.openAlertCount == null ? 0 : summary.openAlertCount,
      farmCount: summary.farmCount == null ? 0 : summary.farmCount,
      unitCount: summary.unitCount == null ? 0 : summary.unitCount,
      profitEstimate: summary.profitEstimate == null ? 0 : summary.profitEstimate,
      taskCompletionRateText: formatPercent(summary.taskCompletionRate),
    },
    metricTrend: Array.isArray(charts.metricTrend) ? charts.metricTrend : [],
    alertTrend: Array.isArray(charts.alertTrend) ? charts.alertTrend : [],
  };
}

function normalizeFarmReport(report) {
  if (!report) {
    return null;
  }
  const summary = report.summary || {};
  return {
    ...report,
    summary: {
      ...summary,
      highAlertCount: summary.highAlertCount == null ? 0 : summary.highAlertCount,
    },
    subordinateStats: Array.isArray(report.subordinateStats) ? report.subordinateStats : [],
  };
}

function normalizeTenantReport(report) {
  if (!report) {
    return null;
  }
  const summary = report.summary || {};
  return {
    ...report,
    summary: {
      ...summary,
      memberCount: summary.memberCount == null ? 0 : summary.memberCount,
    },
    farmRanking: Array.isArray(report.farmRanking) ? report.farmRanking : [],
  };
}

function normalizeSnapshots(items = []) {
  return items.map((item) => {
    const summary = item.summary || {};
    return {
      ...item,
      scopeTypeLabel: item.scopeType === 'TENANT' ? '企业日报' : '场区日报',
      openAlertCount: summary.openAlertCount == null ? 0 : summary.openAlertCount,
      taskCompletionRateText: formatPercent(summary.taskCompletionRate),
    };
  });
}

function buildIndicatorState(definitions = [], preferredCode = '') {
  const normalizedDefinitions = metadataService.normalizeIndicatorDefinitions(definitions)
    .filter((item) => item.enabled !== false);
  const baseOptions = metadataService.buildIndicatorOptions(normalizedDefinitions, preferredCode)
    .filter((item) => item.code);
  const optionCodeSet = new Set(baseOptions.map((item) => item.code));
  const activeIndicatorCode = preferredCode && optionCodeSet.has(preferredCode)
    ? preferredCode
    : ((baseOptions[0] && baseOptions[0].code) || String(preferredCode || '').trim());

  return {
    indicatorDefinitions: normalizedDefinitions,
    indicatorOptions: decorateIndicatorOptions(baseOptions, activeIndicatorCode),
    activeIndicatorCode,
    activeIndicatorLabel: metadataService.resolveIndicatorLabel(activeIndicatorCode, normalizedDefinitions),
  };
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
    farmHintText: '暂无场区',
    context: {},
    rangeOptions: decorateRangeOptions('week'),
    activeRange: 'week',
    indicatorDefinitions: [],
    indicatorOptions: [],
    activeIndicatorCode: '',
    activeIndicatorLabel: '现场指标',
    dashboard: normalizeDashboard(),
    farmReport: null,
    tenantReport: null,
    reportSnapshots: [],
    hasReportSnapshots: false,
  },

  async onShow() {
    try {
      await sessionService.bootstrapTenantPage(this, {
        pagePath: '/pages/reporting/index',
        onPageReady: async (pageState) => {
          this.setData({
            session: pageState.session,
            roleLabel: permission.roleLabel(permission.getRole(pageState.session)),
            farms: pageState.farms,
            context: pageState.context,
            ...getFarmPickerState(pageState.farms, pageState.context.farmId),
          });
          await this.loadReports();
        },
        onIntent: async (intent) => this.consumeMessageIntent(intent),
      });
    } catch (error) {
      showError(error.message || '报表加载失败');
    }
  },

  async loadReports() {
    const { session, context, activeRange, activeIndicatorCode } = this.data;
    const role = permission.getRole(session || {});
    const tenantId = context.tenantId;
    const farmId = context.farmId;
    const indicatorsResult = await metadataService.listIndicators(tenantId);
    const indicatorDefinitions = ((indicatorsResult.data || {}).items || []).filter((item) => item.enabled !== false);
    const initialIndicatorState = buildIndicatorState(indicatorDefinitions, activeIndicatorCode);
    const indicatorCode = initialIndicatorState.activeIndicatorCode;

    const tasks = [
      reportingService.getRoleDashboard({ tenantId, farmId, dateType: activeRange, indicatorCode }),
    ];
    if (role === 'OWNER') {
      tasks.push(reportingService.getTenantReport({ tenantId, dateType: activeRange, indicatorCode }));
    } else if (role === 'MANAGER') {
      tasks.push(reportingService.getFarmReport({ tenantId, farmId, dateType: activeRange, indicatorCode }));
    } else {
      tasks.push(Promise.resolve({ data: null }));
    }
    const canManage = permission.canManageTenant(session || {});
    if (canManage) {
      tasks.push(reportingService.listReportSnapshots({ tenantId, farmId, snapshotType: 'DAILY', limit: 20 }));
    } else {
      tasks.push(Promise.resolve({ data: { items: [] } }));
    }

    const [dashboardResult, detailResult, snapshotsResult] = await Promise.all(tasks);
    const dashboardData = dashboardResult.data || {};
    const reportSnapshots = normalizeSnapshots((snapshotsResult.data || {}).items || []);
    const resolvedIndicatorCode = ((dashboardData.scope || {}).metricIndicatorCode) || dashboardData.metricIndicatorCode || indicatorCode;
    const finalIndicatorState = buildIndicatorState(indicatorDefinitions, resolvedIndicatorCode);

    this.setData({
      ...finalIndicatorState,
      dashboard: normalizeDashboard(dashboardData),
      farmReport: role === 'MANAGER' ? normalizeFarmReport(detailResult.data || null) : null,
      tenantReport: role === 'OWNER' ? normalizeTenantReport(detailResult.data || null) : null,
      reportSnapshots,
      hasReportSnapshots: reportSnapshots.length > 0,
    });
  },

  async consumeMessageIntent() {
    const intent = sessionService.consumePageIntent('/pages/reporting/index', this.entryOptions);
    this.entryOptions = null;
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
      this.setData({
        context: nextContext,
        ...getFarmPickerState(this.data.farms, nextContext.farmId),
      });
      await this.loadReports();
    }


    const { bizId } = intent;
    if (!bizId) {
      wx.showToast({ title: '已按消息上下文打开日报页面', icon: 'none' });
      return;
    }

    const reportSnapshots = this.data.reportSnapshots || [];
    const matchedIndex = reportSnapshots.findIndex((item) => item._id === bizId || item.snapshotId === bizId);
    if (matchedIndex < 0) {
      wx.showToast({ title: '目标日报已过期或不存在', icon: 'none' });
      return;
    }

    const matchedSnapshot = reportSnapshots[matchedIndex];
    const nextSnapshots = [matchedSnapshot].concat(reportSnapshots.filter((_, index) => index !== matchedIndex));
    this.setData({
      reportSnapshots: nextSnapshots,
      hasReportSnapshots: nextSnapshots.length > 0,
    });
    wx.showToast({ title: '已定位到日报', icon: 'none' });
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
    await this.loadReports();
  },

  switchRange(event) {
    const code = event.currentTarget.dataset.code;
    if (!code || code === this.data.activeRange) {
      return;
    }
    this.setData({
      activeRange: code,
      rangeOptions: decorateRangeOptions(code),
    }, () => {
      this.loadReports().catch((error) => showError(error.message || '切换统计周期失败'));
    });
  },

  switchIndicator(event) {
    const code = String(event.currentTarget.dataset.code || '').trim();
    if (!code || code === this.data.activeIndicatorCode) {
      return;
    }
    const indicatorState = buildIndicatorState(this.data.indicatorDefinitions, code);
    this.setData(indicatorState, () => {
      this.loadReports().catch((error) => showError(error.message || '切换指标失败'));
    });
  },

  goMessages() {
    wx.navigateTo({ url: '/pages/messages/index' });
  },
});
