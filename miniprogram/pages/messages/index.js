const sessionService = require('../../services/session');
const messageService = require('../../services/message');
const permission = require('../../utils/permission');
const { showError } = require('../../services/cloud');

const DEFAULT_MESSAGE_PAGE = '/pages/messages/index';
const DEFAULT_GUIDE_COPY = '可统一管理消息接收方式、订阅授权和通知规则。';
const DEFAULT_CHANNELS = ['INBOX'];
const TAB_PAGES = [
  '/pages/workbench/index',
  '/pages/monitor/index',
  '/pages/alerts/index',
  '/pages/analysis/index',
  '/pages/config-center/index',
];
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
const SEVERITY_OPTIONS = [
  { code: 'HIGH', label: '高风险' },
  { code: 'MEDIUM', label: '中风险' },
  { code: 'LOW', label: '低风险' },
];

const CHANNEL_LABEL_MAP = CHANNEL_OPTIONS.reduce((map, item) => ({
  ...map,
  [item.code]: item.label,
}), {});
const SEVERITY_LABEL_MAP = SEVERITY_OPTIONS.reduce((map, item) => ({
  ...map,
  [item.code]: item.label,
}), {});

function toggleValue(list = [], value) {
  return list.includes(value) ? list.filter((item) => item !== value) : list.concat(value);
}

function normalizeSeverityScope(value = []) {
  const values = Array.isArray(value) ? value : [value];
  return Array.from(new Set(values
    .map((item) => String(item || '').trim().toUpperCase())
    .filter((item) => SEVERITY_LABEL_MAP[item])));
}

function decorateSeverityOptions(selectedScopes = []) {
  const activeScopes = normalizeSeverityScope(selectedScopes);
  return SEVERITY_OPTIONS.map((item) => {
    const active = activeScopes.includes(item.code);
    return {
      ...item,
      active,
      activeClass: active ? 'channel-chip--active' : '',
    };
  });
}

function buildSeverityDraftState(selectedScopes = []) {
  const scopes = normalizeSeverityScope(selectedScopes);
  return {
    draftSeverityScope: scopes,
    severityOptions: decorateSeverityOptions(scopes),
    severitySummaryText: scopes.length ? scopes.map((item) => SEVERITY_LABEL_MAP[item]).join(' / ') : '全部级别',
  };
}

function stringifyTemplatePayload(payload = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !Object.keys(payload).length) {
    return '';
  }
  try {
    return JSON.stringify(payload, null, 2);
  } catch (error) {
    return '';
  }
}

function parseTemplatePayloadText(value = '') {
  const text = String(value || '').trim();
  if (!text) {
    return {};
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('模板附加字段必须是 JSON 对象');
    }
    return parsed;
  } catch (error) {
    throw new Error('模板附加字段必须是合法 JSON 对象');
  }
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

function shouldShowOfficialAccountFields(channels = [], canEditRules = false) {
  return canEditRules && channels.includes('OFFICIAL_ACCOUNT');
}

function normalizePagePath(path = '') {
  const value = String(path || '').trim();
  if (!value) {
    return '';
  }
  return value.startsWith('/') ? value : `/${value}`;
}

function resolvePageLabel(path = '') {
  const normalized = normalizePagePath(path);
  const pageMap = {
    '/pages/messages/index': '消息中心',
    '/pages/reporting/index': '报表中心',
    '/pages/alerts/index': '预警处置',
    '/pages/workbench/index': '工作台',
    '/pages/monitor/index': '监控中心',
    '/pages/analysis/index': '经营分析',
    '/pages/config-center/index': '配置中心',
    '/pages/ai-advisor/index': 'AI 决策',
  };

  return pageMap[normalized] || (normalized ? '自定义页面' : '消息中心');
}

function resolveMessagePage(message = {}) {
  const eventPageMap = {
    ALERT: '/pages/alerts/index',
    TASK: '/pages/workbench/index',
    DAILY_REPORT: '/pages/reporting/index',
    AI_DIGEST: '/pages/ai-advisor/index',
  };
  return normalizePagePath(message.miniprogramPage || eventPageMap[message.eventType] || DEFAULT_MESSAGE_PAGE);
}

function buildMessageUrl(page = '', bizId = '', eventType = '', messageId = '', context = {}) {
  const targetPage = normalizePagePath(page);
  if (!targetPage) {
    return '';
  }
  const query = [];
  if (context.tenantId) {
    query.push(`tenantId=${encodeURIComponent(context.tenantId)}`);
  }
  if (context.farmId) {
    query.push(`farmId=${encodeURIComponent(context.farmId)}`);
  }
  if (context.unitId) {
    query.push(`unitId=${encodeURIComponent(context.unitId)}`);
  }
  if (bizId) {
    query.push(`bizId=${encodeURIComponent(bizId)}`);
  }
  if (eventType) {
    query.push(`eventType=${encodeURIComponent(eventType)}`);
  }
  if (messageId) {
    query.push(`messageId=${encodeURIComponent(messageId)}`);
  }
  return query.length ? `${targetPage}?${query.join('&')}` : targetPage;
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
    const templatePayload = item.templatePayload || {};
    const severityDraftState = buildSeverityDraftState(item.severityScope || []);
    return {
      ...item,
      eventLabel: EVENT_LABEL_MAP[item.eventType] || item.eventType,
      channelLabel: CHANNEL_LABEL_MAP[item.channel] || item.channel,
      roleDisplay: permission.roleLabel(item.role),
      draftEnabled,
      draftTemplateId,
      draftMiniprogramPage,
      draftCooldownMinutes,
      draftTemplatePayloadText: stringifyTemplatePayload(templatePayload),
      scheduleText: item.scheduleType === 'DAILY' ? '按日报节奏发送' : '实时触发',
      statusText: draftEnabled ? '已启用' : '未启用',
      statusClass: draftEnabled ? 'rule-status--on' : '',
      templateDisplay: draftTemplateId ? '已配置' : '未配置',
      templatePayloadDisplay: Object.keys(templatePayload).length ? '已自定义字段' : '使用默认字段',
      pageDisplay: resolvePageLabel(draftMiniprogramPage),
      isMiniProgramChannel: item.channel === 'MINIPROGRAM',
      supportsSeverityScope: ['ALERT', 'AI_DIGEST'].includes(item.eventType),
      ...severityDraftState,
    };
  });
}


function decorateMessages(items = []) {
  return items.map((item) => {
    const isRead = !!item.read;
    const targetPage = resolveMessagePage(item);
    const canNavigate = !!targetPage && targetPage !== DEFAULT_MESSAGE_PAGE;
    return {
      ...item,
      isRead,
      targetPage,
      targetPageLabel: resolvePageLabel(targetPage),
      canNavigate,
      actionText: canNavigate ? '查看详情' : '查看消息',
      eventLabel: EVENT_LABEL_MAP[item.eventType] || '系统消息',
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
    channelCountText: `${DEFAULT_CHANNELS.length} 种接收方式`,
    binding: null,
    rules: [],
    hasRules: false,
    messages: [],
    hasMessages: false,
    unreadCount: 0,
    canEditRules: false,
    showOfficialAccountFields: false,
    unionidReady: false,
    unionidStatusText: '待授权',
    heroDesc: DEFAULT_GUIDE_COPY,
    bindingForm: {
      channels: DEFAULT_CHANNELS,
      displayName: '',
      officialOpenid: '',
      officialAppId: '',
      subscribeStatusMap: {},
    },
    subscribeTemplateIds: [],
  },


  async onShow() {
    try {
      await sessionService.bootstrapTenantPage(this, {
        initOptions: { includeFarms: false },
        onPageReady: async (pageState) => {
          const canEditRules = permission.getRole(pageState.session) === 'OWNER';
          this.setData({
            session: pageState.session,
            context: pageState.context,
            roleLabel: permission.roleLabel(permission.getRole(pageState.session)),
            canEditRules,
            heroDesc: canEditRules
              ? '可统一维护消息接收方式和通知策略，确保预警、任务和日报及时触达。'
              : '在这里查看系统消息，并完成小程序消息订阅授权。',
          });
          await this.loadData();
        },
      });
    } catch (error) {
      showError(error.message || '消息中心加载失败');
    }
  },

  async loadData() {
    const { context, session, canEditRules } = this.data;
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
      subscribeTemplateIds: data.subscribeTemplateIds || [],
      channelOptions: decorateChannelOptions(bindingForm.channels),
      channelCount,
      channelCountText: `${channelCount} 种接收方式`,
      unionidReady,
      unionidStatusText: unionidReady ? '已完成' : '待授权',
      showOfficialAccountFields: shouldShowOfficialAccountFields(bindingForm.channels, canEditRules),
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

  toggleRuleSeverity(event) {
    const index = Number(event.currentTarget.dataset.index);
    const code = String(event.currentTarget.dataset.code || '').toUpperCase();
    const rule = (this.data.rules || [])[index];
    if (!rule || !code) {
      return;
    }
    const nextScopes = toggleValue(rule.draftSeverityScope || [], code);
    const nextState = buildSeverityDraftState(nextScopes);
    this.setData({
      [`rules[${index}].draftSeverityScope`]: nextState.draftSeverityScope,
      [`rules[${index}].severityOptions`]: nextState.severityOptions,
      [`rules[${index}].severitySummaryText`]: nextState.severitySummaryText,
    });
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
      channelCountText: `${channelCount} 种接收方式`,
      showOfficialAccountFields: shouldShowOfficialAccountFields(channels, this.data.canEditRules),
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
      wx.showToast({ title: '接收方式已保存', icon: 'success' });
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
      showError('启用外发通知前请先填写模板编号');
      return;
    }

    let templatePayload;
    try {
      templatePayload = parseTemplatePayloadText(rule.draftTemplatePayloadText);
    } catch (error) {
      showError(error.message || '模板字段格式不正确');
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
        severityScope: rule.draftSeverityScope || [],
        templatePayload,
      });
      wx.showToast({ title: '通知策略已保存', icon: 'success' });
      await this.loadData();
    } catch (error) {
      showError(error.message || '保存通知策略失败');
    }
  },


  async requestSubscribe() {
    const tmplIds = Array.from(new Set([
      ...(this.data.subscribeTemplateIds || []),
      ...(this.data.rules || [])
        .filter((item) => item.channel === 'MINIPROGRAM' && item.draftTemplateId)
        .map((item) => item.draftTemplateId),
    ].filter(Boolean)));
    if (!tmplIds.length) {
      showError('当前租户还未配置可订阅的小程序模板');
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

  async markMessageReadById(messageId, options = {}) {
    if (!messageId) {
      return;
    }
    try {
      await messageService.markMessageRead({ messageId });
      if (!options.silent) {
        await this.loadData();
      }
    } catch (error) {
      if (!options.silent) {
        throw error;
      }
    }
  },

  async openMessage(event) {
    const {
      id,
      page,
      bizId,
      eventType,
      read,
      tenantId,
      farmId,
      unitId,
    } = event.currentTarget.dataset;
    const targetPage = normalizePagePath(page);
    if (!targetPage || targetPage === DEFAULT_MESSAGE_PAGE) {
      if (id && !read) {
        await this.markMessageReadById(id);
      }
      return;
    }

    if (id && !read) {
      await this.markMessageReadById(id, { silent: true });
      this.loadData().catch(() => {});
    }

    const intentContext = {
      tenantId: tenantId || '',
      farmId: farmId || '',
      unitId: unitId || '',
    };
    const url = buildMessageUrl(targetPage, bizId, eventType, id, intentContext);
    if (TAB_PAGES.includes(targetPage)) {
      sessionService.setPageIntent({
        page: targetPage,
        tenantId: intentContext.tenantId,
        farmId: intentContext.farmId,
        unitId: intentContext.unitId,
        bizId,
        eventType,
        messageId: id,
      });
      wx.switchTab({ url: targetPage });
      return;
    }
    wx.navigateTo({ url });
  },



  async markRead(event) {
    try {
      await this.markMessageReadById(event.currentTarget.dataset.id);
    } catch (error) {
      showError(error.message || '标记失败');
    }
  },
});
