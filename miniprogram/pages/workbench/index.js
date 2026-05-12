const sessionService = require('../../services/session');
const tenantService = require('../../services/tenant');
const farmService = require('../../services/farm');
const alertsService = require('../../services/alerts');
const analysisService = require('../../services/analysis');
const reportingService = require('../../services/reporting');
const messageService = require('../../services/message');
const permission = require('../../utils/permission');
const tenantContext = require('../../utils/tenant-context');
const { showError } = require('../../services/cloud');

const STATUS_LABEL_MAP = {
  OPEN: '待响应',
  IN_PROGRESS: '处理中',
  DONE: '已完成',
  CLOSED: '已关闭',
};

const PRIORITY_LABEL_MAP = {
  HIGH: '高优',
  MEDIUM: '中优',
  LOW: '低优',
};

const SOURCE_LABEL_MAP = {
  ALERT: '预警处置',
  MANUAL: '手工任务',
};

function formatPercent(value) {
  return `${Math.round((Number(value) || 0) * 100)}%`;
}

function formatDueLabel(value) {
  if (!value) {
    return '时限待定';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '时限待定';
  }

  const diffHours = Math.ceil((date.getTime() - Date.now()) / (60 * 60 * 1000));
  if (diffHours <= 0) {
    return '已到期';
  }
  if (diffHours <= 24) {
    return `${diffHours}小时内`;
  }
  return `${date.getMonth() + 1}/${date.getDate()}前`;
}

function formatTasks(items = []) {
  return items.map((item) => {
    const status = item.status || 'OPEN';
    const priority = item.priority || 'MEDIUM';
    const title = item.title || item.roleDisplay || '待处理任务';
    const description = item.description || item.note || '建议尽快补充执行记录';
    const actionLabel = item.actionLabel || '安排处理';
    return {
      ...item,
      status,
      priority,
      title,
      description,
      actionLabel,
      statusLabel: STATUS_LABEL_MAP[status] || status,
      priorityLabel: PRIORITY_LABEL_MAP[priority] || '标准',
      sourceLabel: SOURCE_LABEL_MAP[item.source] || '运营待办',
      roleDisplay: permission.roleLabel(item.role),
      dueLabel: formatDueLabel(item.dueAt),
      canClaim: status === 'OPEN',
      canComplete: !['DONE', 'CLOSED'].includes(status),
      canInspect: item.source === 'ALERT',
    };
  });
}

function getFarmPickerState(farms = [], farmId = '') {
  const farmLabels = farms.map((item) => item.farmName || item.displayName || '未命名场区');
  const matchedIndex = farms.findIndex((item) => item._id === farmId);
  const currentFarmIndex = matchedIndex > -1 ? matchedIndex : 0;
  const hasSelection = !!farmId && matchedIndex > -1;
  return {
    farmLabels,
    currentFarmIndex,
    currentFarmLabel: hasSelection ? (farmLabels[currentFarmIndex] || '请选择场区') : (farms.length === 1 ? (farmLabels[0] || '请选择场区') : '请选择场区'),
    farmHintText: !farms.length ? '请先创建场区' : (hasSelection ? '点按切换' : (farms.length === 1 ? '当前唯一场区' : '请选择后查看场区数据')),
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
    currentFarmLabel: '请选择场区',
    farmHintText: '请先创建场区',
    context: {},
    tasks: [],
    hasTasks: false,
    tasksCount: 0,
    summary: {
      farmCount: 0,
      unitCount: 0,
      openCount: 0,
      profit: 0,
    },
    roleLabel: '技术员',
    taskCompletionRateText: '0%',
    unreadCount: 0,
  },

  async onShow() {
    try {
      await sessionService.bootstrapTenantPage(this, {
        pagePath: '/pages/workbench/index',
        onPageReady: async (pageState) => {
          const session = pageState.session || {};
          if (session.needsOnboarding) {
            wx.navigateTo({ url: '/pages/onboarding/index' });
            return { skipIntent: true };
          }
          await this.loadData(pageState);
          return null;
        },
        onIntent: async (intent) => this.consumeMessageIntent(intent),
      });
    } catch (error) {
      showError(error.message || '工作台加载失败');
    }
  },

  async loadData(sessionOrPageState) {
    const pageState = sessionOrPageState && sessionOrPageState.context
      ? sessionOrPageState
      : await sessionService.initTenantPage({ session: sessionOrPageState });
    const tenantId = pageState.tenantId;

    const [tenantProfileResult, profitResult] = await Promise.all([
      tenantService.getTenantProfile(tenantId),
      analysisService.getProfitOverview({ tenantId, limit: 1 }),
    ]);

    const [tasksResult, alertSummaryResult, dashboardResult, messageResult] = await Promise.all([
      tenantService.listMyTasks({ tenantId, farmId: pageState.context.farmId }),
      alertsService.getAlertSummary({ tenantId, farmId: pageState.context.farmId }),
      reportingService.getRoleDashboard({ tenantId, farmId: pageState.context.farmId, dateType: 'week' }),
      messageService.getMessageCenter({ tenantId, limit: 5 }),
    ]);

    const dashboard = dashboardResult.data || {};
    const messageCenter = messageResult.data || {};
    const tasks = formatTasks(tasksResult.data.items || []);

    this.setData({
      session: pageState.session,
      farms: pageState.farms,
      context: pageState.context,
      tasks,
      hasTasks: tasks.length > 0,
      tasksCount: tasks.length,
      summary: {
        farmCount: (dashboard.summary || {}).farmCount || tenantProfileResult.data.summary.farmCount || 0,
        unitCount: (dashboard.summary || {}).unitCount || tenantProfileResult.data.summary.unitCount || 0,
        openCount: (dashboard.summary || {}).openAlertCount || alertSummaryResult.data.summary.openCount || 0,
        profit: (dashboard.summary || {}).profitEstimate || ((profitResult.data.latest || {}).estimatedProfit) || 0,
      },
      dashboardScopeLabel: (dashboard.scope || {}).scopeLabel || '租户总览',
      taskCompletionRateText: formatPercent((dashboard.summary || {}).taskCompletionRate || 0),
      unreadCount: messageCenter.unreadCount || 0,
      roleLabel: permission.roleLabel(permission.getRole(pageState.session)) || '技术员',
      ...getFarmPickerState(pageState.farms, pageState.context.farmId),
    });
  },

  async consumeMessageIntent(intentPayload) {
    const intent = intentPayload || sessionService.consumePageIntent('/pages/workbench/index', this.entryOptions);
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
      await this.loadData({
        session: this.data.session,
        farms: this.data.farms,
        context: nextContext,
        tenantId: nextContext.tenantId,
      });
    }


    const { bizId } = intent;
    if (!bizId) {
      wx.showToast({ title: '已按消息上下文打开任务页面', icon: 'none' });
      return;
    }

    const tasks = this.data.tasks || [];
    const matchedIndex = tasks.findIndex((item) => item._id === bizId || item.taskId === bizId);
    if (matchedIndex < 0) {
      wx.showToast({ title: '目标任务不存在或已处理', icon: 'none' });
      return;
    }

    const matchedTask = tasks[matchedIndex];
    const nextTasks = [matchedTask].concat(tasks.filter((_, index) => index !== matchedIndex));
    this.setData({ tasks: nextTasks });
    wx.showToast({ title: '已定位到任务', icon: 'none' });
  },


  async syncTask(taskId, status, note, successTitle) {

    await tenantService.updateMyTaskStatus({ taskId, status, note });
    wx.showToast({ title: successTitle, icon: 'success' });
    await this.loadData(this.data.session || {});
  },

  async handleFarmPickerChange(event) {
    const index = Number(event.detail.value);
    const farm = this.data.farms[index];
    if (!farm) {
      return;
    }

    const current = tenantContext.switchFarm(this.data.context, farm._id);

    tenantContext.persistContext(current);
    this.setData({
      context: current,
      currentFarmIndex: index,
      currentFarmLabel: this.data.farmLabels[index] || '请选择场区',
    });
    try {
      await this.loadData(this.data.session || {});
    } catch (error) {
      showError(error.message || '切换场区失败');
    }
  },

  async handleStartTask(event) {
    try {
      await this.syncTask(
        event.currentTarget.dataset.taskId,
        'IN_PROGRESS',
        '已在工作台接单处理',
        '已开始处理',
      );
    } catch (error) {
      showError(error.message || '更新任务失败');
    }
  },

  async handleCompleteTask(event) {
    try {
      await this.syncTask(
        event.currentTarget.dataset.taskId,
        'DONE',
        '已在工作台完成闭环处置',
        '已完成',
      );
    } catch (error) {
      showError(error.message || '完成任务失败');
    }
  },

  goMonitor() {
    wx.switchTab({ url: '/pages/monitor/index' });
  },

  goConfig() {
    wx.switchTab({ url: '/pages/config-center/index' });
  },

  goAnalysis() {
    wx.switchTab({ url: '/pages/analysis/index' });
  },

  goAlerts() {
    wx.switchTab({ url: '/pages/alerts/index' });
  },

  goReporting() {
    wx.navigateTo({ url: '/pages/reporting/index' });
  },

  goAdvisor() {
    wx.navigateTo({ url: '/pages/ai-advisor/index' });
  },

  goMessages() {
    wx.navigateTo({ url: '/pages/messages/index' });
  },
});

