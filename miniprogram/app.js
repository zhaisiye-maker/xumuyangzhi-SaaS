const { envId, appName } = require('./config/env');
const { fetchSession } = require('./services/session');

App({
  async onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上基础库以支持云能力');
      return;
    }

    wx.cloud.init({
      env: envId,
      traceUser: true,
    });

    try {
      await this.restoreSession(true);
    } catch (error) {
      console.error('restore session failed', error);
    }
  },

  async restoreSession(silent) {
    if (!silent) {
      wx.showLoading({ title: '恢复会话中' });
    }

    try {
      const session = await fetchSession();
      this.globalData.session = session;
      return session;
    } finally {
      if (!silent) {
        wx.hideLoading();
      }
    }
  },

  setSession(session) {
    this.globalData.session = session;
  },

  setTenantContext(context) {
    this.globalData.tenantContext = context;
  },

  globalData: {
    envId,
    appName,
    session: null,
    tenantContext: {
      tenantId: '',
      farmId: '',
      unitId: '',
    },
  },
});
