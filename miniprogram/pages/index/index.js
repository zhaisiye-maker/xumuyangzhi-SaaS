const sessionService = require('../../services/session');
const permission = require('../../utils/permission');
const { showError } = require('../../services/cloud');

const LANDING_ERROR_MESSAGE = '暂时无法连接系统，请稍后重试';

function buildTenantOptions(session = {}) {
  const tenantMap = session.tenantMap || (!Array.isArray(session.tenants) && session.tenants) || {};
  const memberships = Array.isArray(session.memberships) ? session.memberships : [];
  const items = [];
  const seen = new Set();

  memberships.forEach((membership) => {
    const tenantId = String((membership || {}).tenantId || '').trim();
    if (!tenantId || seen.has(tenantId)) {
      return;
    }
    const tenant = tenantMap[tenantId] || {};
    items.push({
      tenantId,
      tenantName: tenant.tenantName || membership.displayName || tenantId,
      role: membership.role || 'TECHNICIAN',
      roleLabel: permission.roleLabel(membership.role),
    });
    seen.add(tenantId);
  });

  const currentTenantId = String(session.currentTenantId || '').trim();
  if (currentTenantId && !seen.has(currentTenantId)) {
    const currentTenant = tenantMap[currentTenantId] || {};
    items.push({
      tenantId: currentTenantId,
      tenantName: currentTenant.tenantName || currentTenantId,
      role: (session.currentMembership || {}).role || 'OWNER',
      roleLabel: permission.roleLabel((session.currentMembership || {}).role || 'OWNER'),
    });
  }

  return items;
}

function resolveCurrentTenantState(options = [], currentTenantId = '') {
  const currentIndex = Math.max(options.findIndex((item) => item.tenantId === currentTenantId), 0);
  const currentTenant = options[currentIndex] || null;
  return {
    currentTenantIndex: currentIndex,
    currentTenantLabel: currentTenant ? currentTenant.tenantName : '未选择租户',
    currentRoleLabel: currentTenant ? currentTenant.roleLabel : permission.roleLabel(),
  };
}

Page({
  data: {
    loading: true,
    error: '',
    session: null,
    tenantOptions: [],
    tenantLabels: [],
    currentTenantIndex: 0,
    currentTenantLabel: '未选择租户',
    currentRoleLabel: '技术员',
    canSwitchTenant: false,
    tenantCountText: '0 个可用租户',
  },

  async onShow() {
    this.setData({ loading: true, error: '' });
    try {
      await sessionService.bootstrapTenantPage(this, {
        initOptions: { includeFarms: false },
        onPageReady: async (pageState) => {
          await this.loadEntry({ pageState });
        },
      });
    } catch (error) {
      this.setData({ error: error.message || LANDING_ERROR_MESSAGE, loading: false });
      showError(error.message || LANDING_ERROR_MESSAGE);
    }
  },

  async loadEntry(options = {}) {
    try {
      const pageState = options.pageState || await sessionService.initTenantPage({
        includeFarms: false,
        refreshSession: !!options.refreshSession,
      });
      const session = pageState.session || sessionService.getSession() || {};

      const tenantOptions = buildTenantOptions(session);
      const tenantLabels = tenantOptions.map((item) => item.tenantName);
      const currentTenantState = resolveCurrentTenantState(tenantOptions, session.currentTenantId);
      this.setData({
        session,
        loading: false,
        error: '',
        tenantOptions,
        tenantLabels,
        canSwitchTenant: tenantOptions.length > 1,
        tenantCountText: `${tenantOptions.length} 个可用租户`,
        ...currentTenantState,
      });
    } catch (error) {
      this.setData({ error: LANDING_ERROR_MESSAGE, loading: false });
      showError(LANDING_ERROR_MESSAGE);
    }
  },

  handlePrimary() {
    const { session } = this.data;
    if (!session || session.needsOnboarding) {
      wx.navigateTo({ url: '/pages/onboarding/index' });
      return;
    }
    wx.switchTab({ url: '/pages/workbench/index' });
  },

  handleFeatureTap(event) {
    const { path } = event.currentTarget.dataset;
    const { session } = this.data;
    if (!path) {
      return;
    }
    if (!session || session.needsOnboarding) {
      wx.navigateTo({ url: '/pages/onboarding/index' });
      return;
    }
    wx.switchTab({ url: path });
  },

  async handleTenantChange(event) {
    const index = Number(event.detail.value || 0);
    const nextTenant = this.data.tenantOptions[index];
    if (!nextTenant || !nextTenant.tenantId || nextTenant.tenantId === ((this.data.session || {}).currentTenantId || '')) {
      return;
    }

    this.setData({ loading: true, error: '' });
    try {
      await sessionService.switchTenant(nextTenant.tenantId);
      await this.loadEntry();
      wx.showToast({ title: '已切换租户', icon: 'success' });
    } catch (error) {
      const message = resolveErrorText(error, LANDING_ERROR_MESSAGE);
      this.setData({ loading: false, error: message });
      showError(message || '切换租户失败');
    }
  },

  handleRetry() {
    this.setData({ loading: true, error: '' });
    this.loadEntry({ refreshSession: true });
  },
});

