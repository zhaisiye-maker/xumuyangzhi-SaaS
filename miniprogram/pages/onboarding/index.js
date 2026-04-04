const metadataService = require('../../services/metadata');
const tenantService = require('../../services/tenant');
const farmService = require('../../services/farm');
const { fetchSession } = require('../../services/session');
const { showError } = require('../../services/cloud');

Page({
  data: {
    loading: false,
    templates: [],
    selectedSpeciesCode: 'pig',
    selectedSpeciesLabel: 'pig',
    form: {
      tenantName: '',
      farmName: '',
      displayName: '',
    },
  },

  resolveSpeciesLabel(speciesCode, templates = this.data.templates) {
    const target = (templates || []).find((item) => item.speciesCode === speciesCode);
    return (target && (target.displayName || target.speciesCode)) || speciesCode || '未选择';
  },

  async onLoad() {
    try {
      const result = await metadataService.listSpeciesTemplates();
      const templates = result.data.items || [];
      const selectedSpeciesCode = (templates[0] && templates[0].speciesCode) || 'pig';
      this.setData({
        templates,
        selectedSpeciesCode,
        selectedSpeciesLabel: this.resolveSpeciesLabel(selectedSpeciesCode, templates),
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
      showError('请先填写企业名与首个养殖场');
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
      await fetchSession();
      wx.switchTab({ url: '/pages/workbench/index' });

    } catch (error) {
      showError(error.message || '初始化失败');
    } finally {
      wx.hideLoading();
      this.setData({ loading: false });
    }
  },
});
