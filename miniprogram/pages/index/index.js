const { fetchSession } = require('../../services/session');
const { showError } = require('../../services/cloud');

Page({
  data: {
    loading: true,
    error: '',
    session: null,
  },

  async onLoad() {
    try {
      const session = await fetchSession();
      this.setData({ session, loading: false });
    } catch (error) {
      this.setData({ error: error.message || '初始化失败', loading: false });
      showError(error.message || '初始化失败');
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

  handleRetry() {
    this.setData({ loading: true, error: '' });
    this.onLoad();
  },
});
