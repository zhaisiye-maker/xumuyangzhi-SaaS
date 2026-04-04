const sessionService = require('../../services/session');
const messageService = require('../../services/message');
const tenantContext = require('../../utils/tenant-context');
const permission = require('../../utils/permission');
const { showError } = require('../../services/cloud');

const DEFAULT_MESSAGE_PAGE = '/pages/messages/index';
const DEFAULT_AI_COPY = '模板 ID、落地页和启停状态确认后，即可进入真实外发链路。';
const DEFAULT_CHANNELS = ['INBOX'];
const CHANNEL_OPTIONS = [
  { code: 'INBOX', label: '站内消息' },
  { code: 'MINIPROGRAM', label: '小程序订阅消息' },
  { code: 'OFFICIAL_ACCOUNT', label: '服务号消息' },
];

const EVENT_LABEL_MAP = {
  ALERT: '预警通知',
  TASK: '任务派发',
  DAILY_REPORT: '日报推送',
  AI_DIGEST: 'AI 决策摘要',
};

const CHANNEL_LABEL_MAP = CHANNEL_OPTIONS.reduce((map, item) => ({
  ...map,
  [item.code]: item.label,
}), {});

function toggleValue(list = [], value) {
  return list.includes(value) ? list.filter((item) => item !== value) : list.concat(value);
}

function decorateChannelOptions(selectedChannels = []) {
  return CHANNEL_OPTIONS.map((item) => {
    const active = selectedChannels.includes(item.code);
    return {
      ...item,
      active,
      activeClass: active ? 'channel-chip--active' : '',
    };
  });
}

function buildBindingForm(binding, session) {
  const channels = (binding && binding.channels) || DEFAULT_CHANNELS;
  return {
    channels,
    displayName: (binding && binding.displayName) || (((session || {}).userProfile || {}).displayName || ''),
    officialOpenid: (binding && binding.officialOpenid) || '',
    officialAppId: (binding && binding.officialAppId) || '',
    subscribeStatusMap: (binding && binding.subscribeStatusMap) || {},
  };
}

function decorateRules(items = []) {
  return items.map((item) => {
    const draftEnabled = !!item.enabled;
    const draftTemplateId = item.templateId || '';
    const draftMiniprogramPage = item.miniprogramPage || DEFAULT_MESSAGE_PAGE;
    const draftCooldownMinutes = String(item.cooldownMinutes || 30);
    return {
      ...item,
      eventLabel: EVENT_LABEL_MAP[item.eventType] || item.eventType,
      channelLabel: CHANNEL_LABEL_MAP[item.channel] || item.channel,
      roleDisplay: permission.roleLabel(item.role),
      draftEnabled,
      draftTemplateId,
      draftMiniprogramPage,
      draftCooldownMinutes,
      scheduleText: item.scheduleType === 'DAILY' ? '按日报节奏发送' : '实时触发',
      statusText: draftEnabled ? '已启用' : '未启用',
      statusClass: draftEnabled ? 'rule-status--on' : '',
      templateDisplay: draftTemplateId || '待配置',
      pageDisplay: draftMiniprogramPage || DEFAULT_MESSAGE_PAGE,
      isMiniProgramChannel: item.channel === 'MINIPROGRAM',
    };
  });
}

function decorateMessages(items = []) {
  return items.map((item) => {
    const isRead = !!item.read;
    return {
      ...item,
      isRead,
      showMarkRead: !isRead,
      cardClass: isRead ? 'message-card--read' : '',
    };
  });
}

Page({
  data: {
    session: null,
    roleLabel: '技术员',
    context: {},
    channelOptions: decorateChannelOptions(DEFAULT_CHANNELS),
    channelCount: DEFAULT_CHANNELS.length,
    channelCountText: `${DEFAULT_CHANNELS.length} 个接收通道`,
    binding: null,
    rules: [],
    hasRules: false,
    messages: [],
    hasMessages: false,
    unreadCount: 0,
    canEditRules: false,
    unionidReady: false,
    unionidStatusText: '待确认',
    heroDesc: `当前页面既负责绑定接收通道，也负责维护通知规则。${DEFAULT_AI_COPY}`,
    bindingForm: {
      channels: DEFAULT_CHANNELS,
      displayName: '',
      officialOpenid: '',
      officialAppId: '',
      subscribeStatusMap: {},
    },
  },

  async onShow() {
    try {
      const session = await sessionService.fetchSession();
      const context = tenantContext.readContext();
      const nextContext = {
        tenantId: context.tenantId || session.currentTenantId,
        farmId: context.farmId || '',
        unitId: context.unitId || '',
      };
      this.setData({
        session,
        context: nextContext,
        roleLabel: permission.roleLabel(permission.getRole(session)),
        canEditRules: permission.getRole(session) === 'OWNER',
      });
      await this.loadData();
    } catch (error) {
      showError(error.message || '消息中心加载失败');
    }
  },

  async loadData() {
    const { context, session } = this.data;
    const result = await messageService.getMessageCenter({ tenantId: context.tenantId, limit: 30 });
    const data = result.data || {};
    const binding = data.binding || null;
    const bindingForm = buildBindingForm(binding, session);
    const rules = decorateRules(data.rules || []);
    const messages = decorateMessages(data.messages || []);
    const unionidReady = !!data.unionidReady;
    const channelCount = bindingForm.channels.length;
    this.setData({
      binding,
      rules,
      hasRules: rules.length > 0,
      messages,
      hasMessages: messages.length > 0,
      unreadCount: data.unreadCount || 0,
      bindingForm,
      channelOptions: decorateChannelOptions(bindingForm.channels),
      channelCount,
      channelCountText: `${channelCount} 个接收通道`,
      unionidReady,
      unionidStatusText: unionidReady ? '已就绪' : '待确认',
    });
  },

  handleInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`bindingForm.${field}`]: event.detail.value });
  },

  handleRuleInput(event) {
    const { index, field } = event.currentTarget.dataset;
    this.setData({ [`rules[${index}].${field}`]: event.detail.value });
  },

  handleRuleEnabledChange(event) {
    const index = event.currentTarget.dataset.index;
    const draftEnabled = !!event.detail.value;
    this.setData({
      [`rules[${index}].draftEnabled`]: draftEnabled,
      [`rules[${index}].statusText`]: draftEnabled ? '已启用' : '未启用',
      [`rules[${index}].statusClass`]: draftEnabled ? 'rule-status--on' : '',
    });
  },

  toggleChannel(event) {
    const code = event.currentTarget.dataset.code;
    const channels = toggleValue(this.data.bindingForm.channels || [], code);
    const channelCount = channels.length;
    this.setData({
      'bindingForm.channels': channels,
      channelOptions: decorateChannelOptions(channels),
      channelCount,
      channelCountText: `${channelCount} 个接收通道`,
    });
  },

  async saveBinding() {
    try {
      await messageService.upsertMessageBinding({
        tenantId: this.data.context.tenantId,
        channels: this.data.bindingForm.channels,
        displayName: this.data.bindingForm.displayName,
        officialOpenid: this.data.bindingForm.officialOpenid,
        officialAppId: this.data.bindingForm.officialAppId,
        subscribeStatusMap: this.data.bindingForm.subscribeStatusMap,
      });
      wx.showToast({ title: '消息绑定已保存', icon: 'success' });
      await this.loadData();
    } catch (error) {
      showError(error.message || '保存失败');
    }
  },

  async seedRules() {
    try {
      await messageService.seedNotificationRules({ tenantId: this.data.context.tenantId });
      wx.showToast({ title: '默认通知策略已初始化', icon: 'success' });
      await this.loadData();
    } catch (error) {
      showError(error.message || '初始化通知策略失败');
    }
  },

  async saveRule(event) {
    const index = Number(event.currentTarget.dataset.index);
    const rule = (this.data.rules || [])[index];
    if (!rule) {
      return;
    }

    if (rule.channel !== 'INBOX' && rule.draftEnabled && !rule.draftTemplateId) {
      showError('启用外发规则前请先填写模板 ID');
      return;
    }

    try {
      await messageService.upsertNotificationRule({
        tenantId: this.data.context.tenantId,
        eventType: rule.eventType,
        role: rule.role,
        channel: rule.channel,
        enabled: !!rule.draftEnabled,
        templateId: rule.draftTemplateId,
        miniprogramPage: rule.draftMiniprogramPage,
        cooldownMinutes: Number(rule.draftCooldownMinutes) || 30,
        scheduleType: rule.scheduleType,
        severityScope: rule.severityScope || [],
        templatePayload: rule.templatePayload || {},
      });
      wx.showToast({ title: '通知策略已保存', icon: 'success' });
      await this.loadData();
    } catch (error) {
      showError(error.message || '保存通知策略失败');
    }
  },

  async requestSubscribe() {
    const tmplIds = Array.from(new Set((this.data.rules || [])
      .filter((item) => item.channel === 'MINIPROGRAM' && item.draftTemplateId)
      .map((item) => item.draftTemplateId)));
    if (!tmplIds.length) {
      showError('请先为小程序通知策略配置模板 ID');
      return;
    }
    try {
      const subscribeStatusMap = await new Promise((resolve, reject) => {
        wx.requestSubscribeMessage({
          tmplIds,
          success: resolve,
          fail: reject,
        });
      });
      this.setData({ 'bindingForm.subscribeStatusMap': subscribeStatusMap });
      await this.saveBinding();
    } catch (error) {
      showError(error.message || '订阅授权失败');
    }
  },

  async markRead(event) {
    try {
      await messageService.markMessageRead({ messageId: event.currentTarget.dataset.id });
      await this.loadData();
    } catch (error) {
      showError(error.message || '标记失败');
    }
  },
});

