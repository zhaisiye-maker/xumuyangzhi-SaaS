const metadataService = require('../../services/metadata');
const tenantService = require('../../services/tenant');
const farmService = require('../../services/farm');
const sessionService = require('../../services/session');
const { showError } = require('../../services/cloud');

function resolveTemplateState(templates = []) {
  const selectedSpeciesCode = metadataService.pickSpeciesCode(templates);
  return {
    templates,
    selectedSpeciesCode,
    selectedSpeciesLabel: metadataService.resolveSpeciesLabel(selectedSpeciesCode, templates),
  };
}

Page({
  data: {
    loading: false,
    templates: [],
    selectedSpeciesCode: 'pig',
    selectedSpeciesLabel: metadataService.resolveSpeciesLabel('pig'),
    form: {
      tenantName: '',
      farmName: '',
      displayName: '',
    },
  },

  resolveSpeciesLabel(speciesCode, templates = this.data.templates) {
    return metadataService.resolveSpeciesLabel(speciesCode, templates);
  },

  async onShow() {
    try {
      await sessionService.bootstrapTenantPage(this, {
        initOptions: { includeFarms: false, includeSpeciesTemplates: true },
        onPageReady: async (pageState) => {
          const session = pageState.session || {};
          if (!session.needsOnboarding) {
            wx.switchTab({ url: '/pages/workbench/index' });
            return { skipIntent: true };
          }
          this.setData(resolveTemplateState(pageState.speciesTemplates || []));
          return null;
        },
      });
    } catch (error) {
      showError(error.message || '模板加载失败');
    }
  },

  handleInput(event) {
    const { field } = event.currentTarget.dataset;
    this.setData({
      [`form.${field}`]: event.detail.value,
    });
  },

  selectSpecies(event) {
    const selectedSpeciesCode = event.currentTarget.dataset.code;
    this.setData({
      selectedSpeciesCode,
      selectedSpeciesLabel: this.resolveSpeciesLabel(selectedSpeciesCode),
    });
  },

  async submit() {
    const { form, selectedSpeciesCode } = this.data;
    if (!form.tenantName || !form.farmName) {
      showError('请先填写企业名称和首个场区');
      return;
    }

    this.setData({ loading: true });
    wx.showLoading({ title: '初始化中' });

    try {
      const tenantResult = await tenantService.createTenant({
        tenantName: form.tenantName,
        displayName: form.displayName,
        primarySpeciesCode: selectedSpeciesCode,
      });
      const tenant = tenantResult.data.tenant;
      const farmResult = await farmService.createFarm({
        tenantId: tenant._id,
        farmName: form.farmName,
        speciesCodes: [selectedSpeciesCode],
      });
      const farm = farmResult.data.farm;
      await metadataService.bootstrapSpeciesAssets({
        tenantId: tenant._id,
        farmId: farm._id,
        speciesCode: selectedSpeciesCode,
      });
      const pageState = await sessionService.initTenantPage({
        includeFarms: false,
        includeSpeciesTemplates: true,
        refreshSession: true,
      });
      if (pageState.session && !pageState.session.needsOnboarding) {
        wx.switchTab({ url: '/pages/workbench/index' });
        return;
      }
      this.setData(resolveTemplateState(pageState.speciesTemplates || this.data.templates));
      showError('初始化完成，但会话仍未更新，请稍后重试');
    } catch (error) {
      showError(error.message || '初始化失败');
    } finally {
      wx.hideLoading();
      this.setData({ loading: false });
    }
  },
});
