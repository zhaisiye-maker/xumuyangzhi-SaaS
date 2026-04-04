const sessionService = require('../../services/session');
const farmService = require('../../services/farm');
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

Page({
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
    dashboard: normalizeDashboard(),
    farmReport: null,
    tenantReport: null,
    reportSnapshots: [],
    hasReportSnapshots: false,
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
      tenantContext.persistContext(nextContext);
      this.setData({
        session,
        roleLabel: permission.roleLabel(permission.getRole(session)),
        farms,
        context: nextContext,
        ...getFarmPickerState(farms, nextContext.farmId),
      });
      await this.loadReports();
    } catch (error) {
      showError(error.message || '报表加载失败');
    }
  },

  async loadReports() {
    const { session, context, activeRange } = this.data;
    const role = permission.getRole(session || {});
    const tenantId = context.tenantId;
    const farmId = context.farmId;
    const tasks = [
      reportingService.getRoleDashboard({ tenantId, farmId, dateType: activeRange }),
    ];
    if (role === 'OWNER') {
      tasks.push(reportingService.getTenantReport({ tenantId, dateType: activeRange }));
    } else if (role === 'MANAGER') {
      tasks.push(reportingService.getFarmReport({ tenantId, farmId, dateType: activeRange }));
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
    const reportSnapshots = normalizeSnapshots((snapshotsResult.data || {}).items || []);
    this.setData({
      dashboard: normalizeDashboard(dashboardResult.data || {}),
      farmReport: role === 'MANAGER' ? normalizeFarmReport(detailResult.data || null) : null,
      tenantReport: role === 'OWNER' ? normalizeTenantReport(detailResult.data || null) : null,
      reportSnapshots,
      hasReportSnapshots: reportSnapshots.length > 0,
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

  goMessages() {
    wx.navigateTo({ url: '/pages/messages/index' });
  },
});

