const { fetchSession } = require('../../services/session');
const { showError } = require('../../services/cloud');

const LANDING_ERROR_MESSAGE = '暂时无法连接系统，请稍后重试';

Page({
  data: {
    loading: true,
    error: '',
    session: null,
  },

  async onLoad() {
    try {
      const session = await fetchSession();
      this.setData({ session, loading: false, error: '' });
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

  handleRetry() {
    this.setData({ loading: true, error: '' });
    this.onLoad();
  },
});
