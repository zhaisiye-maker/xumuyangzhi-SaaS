const sessionService = require('../../services/session');
const metadataService = require('../../services/metadata');
const farmService = require('../../services/farm');
const tenantContext = require('../../utils/tenant-context');
const permission = require('../../utils/permission');
const { showError } = require('../../services/cloud');

function resolveCurrentFarm(farms = [], farmId = '') {
  return (farms || []).find((item) => item._id === farmId) || null;
}

function buildFarmForm(farm = {}) {
  const location = farm.location || {};
  return {
    farmName: farm.farmName || '',
    region: farm.region || '',
    address: farm.address || '',
    managerName: farm.managerName || '',
    managerMobile: farm.managerMobile || '',
    lat: location.lat !== undefined && location.lat !== null ? String(location.lat) : '',
    lng: location.lng !== undefined && location.lng !== null ? String(location.lng) : '',
  };
}

function hasLocation(farm = {}) {
  const location = farm.location || {};
  return Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lng));
}

Page({
  onLoad(options) {
    this.entryOptions = options || {};
  },

  data: {
    session: null,
    farms: [],
    units: [],
    context: {},
    templates: [],
    configs: [],
    indicators: [],
    stages: [],
    rules: [],
    bootstrapSpeciesCode: 'pig',
    selectedSpeciesLabel: metadataService.resolveSpeciesLabel('pig'),
    enabledSpeciesLabel: '未导入',
    currentFarm: null,
    currentFarmName: '',
    locationReady: false,
    farmForm: {
      farmName: '',
      region: '',
      address: '',
      managerName: '',
      managerMobile: '',
      lat: '',
      lng: '',
    },
    unitForm: {
      unitName: '',
      speciesCode: 'pig',
      stageCode: '',
      quantity: '',
      capacity: '',
      healthStatus: 'NORMAL',
    },
    indicatorForm: {
      speciesCode: 'pig',
      indicatorCode: '',
      indicatorName: '',
      unit: '',
      groupCode: 'environment',
    },
    stageForm: {
      speciesCode: 'pig',
      stageCode: '',
      stageName: '',
      sortOrder: '10',
    },
    ruleForm: {
      speciesCode: 'pig',
      ruleCode: '',
      ruleName: '',
      indicatorCode: '',
      operator: 'GT',
      thresholdValue: '',
      severity: 'MEDIUM',
      suggestion: '',
    },

  },

  resolveSpeciesLabel(speciesCode, templates = this.data.templates) {
    return metadataService.resolveSpeciesLabel(speciesCode, templates);
  },

  resolveEnabledSpeciesLabel(configs, templates) {
    const labels = (configs || []).map((item) => this.resolveSpeciesLabel(item.speciesCode, templates));
    if (!labels.length) {
      return '未导入';
    }
    const uniqueLabels = Array.from(new Set(labels));
    const preview = uniqueLabels.slice(0, 2).join(' · ');
    return uniqueLabels.length > 2 ? `${preview} +${uniqueLabels.length - 2}` : preview;
  },

  resolveFarmName(farms, farmId) {
    const target = resolveCurrentFarm(farms, farmId);
    return target ? target.farmName || target.unitName || '未命名场区' : '';
  },

  syncCurrentFarmState(farms = this.data.farms, farmId = (this.data.context || {}).farmId, options = {}) {
    const currentFarm = resolveCurrentFarm(farms, farmId);
    const nextData = {
      currentFarm,
      currentFarmName: currentFarm ? currentFarm.farmName || currentFarm.unitName || '未命名场区' : '',
      locationReady: hasLocation(currentFarm || {}),
    };

    if (options.syncForm !== false) {
      nextData.farmForm = buildFarmForm(currentFarm || {});
    }

    this.setData(nextData);
  },

  async onShow() {
    try {
      await sessionService.bootstrapTenantPage(this, {
        initOptions: { includeSpeciesTemplates: true },
        pagePath: '/pages/config-center/index',
        onPageReady: async (pageState) => {
          this.setData({
            session: pageState.session,
            farms: pageState.farms,
            context: pageState.context,
            templates: pageState.speciesTemplates,
            roleLabel: permission.roleLabel(permission.getRole(pageState.session)),
            canManage: permission.canManageTenant(pageState.session),
          });
          this.syncCurrentFarmState(pageState.farms, pageState.context.farmId);
          await this.loadData(pageState.speciesTemplates);
        },
        onIntent: async (intent) => this.consumeMessageIntent(intent),
      });
    } catch (error) {
      showError(error.message || '配置中心加载失败');
    }
  },



  async loadData(speciesTemplates = this.data.templates) {
    const { context, indicatorForm, bootstrapSpeciesCode, farms } = this.data;
    const tenantId = context.tenantId;
    const templates = speciesTemplates && speciesTemplates.length
      ? speciesTemplates
      : ((((await metadataService.ensureSpeciesTemplates()) || {}).data || {}).items || []);
    const selectedSpeciesCode = metadataService.pickSpeciesCode(
      templates,
      indicatorForm.speciesCode || bootstrapSpeciesCode,
    );
    const [configsResult, indicatorsResult, stagesResult, rulesResult, unitsResult] = await Promise.all([
      metadataService.listTenantSpeciesConfigs(tenantId),
      metadataService.listIndicators(tenantId, selectedSpeciesCode),
      metadataService.listStages(tenantId, selectedSpeciesCode),
      metadataService.listAlertRules(tenantId, context.farmId),
      farmService.listUnits({ tenantId, farmId: context.farmId, status: 'ACTIVE' }),
    ]);

    const configs = configsResult.data.items || [];
    const indicators = indicatorsResult.data.items || [];
    const currentRuleIndicatorCode = (this.data.ruleForm || {}).indicatorCode || '';
    const resolvedRuleIndicatorCode = indicators.some((item) => item.indicatorCode === currentRuleIndicatorCode)
      ? currentRuleIndicatorCode
      : ((indicators[0] && indicators[0].indicatorCode) || '');

    this.setData({
      templates,
      configs,
      indicators,
      stages: stagesResult.data.items || [],
      rules: rulesResult.data.items || [],
      units: unitsResult.data.items || [],
      bootstrapSpeciesCode: selectedSpeciesCode,
      'unitForm.speciesCode': selectedSpeciesCode,
      'indicatorForm.speciesCode': selectedSpeciesCode,
      'stageForm.speciesCode': selectedSpeciesCode,
      'ruleForm.speciesCode': selectedSpeciesCode,
      'ruleForm.indicatorCode': resolvedRuleIndicatorCode,
      selectedSpeciesLabel: this.resolveSpeciesLabel(selectedSpeciesCode, templates),
      enabledSpeciesLabel: this.resolveEnabledSpeciesLabel(configs, templates),
      currentFarmName: this.resolveFarmName(farms, context.farmId),
    });
  },


  async consumeMessageIntent(intentPayload) {
    const intent = intentPayload || sessionService.consumePageIntent('/pages/config-center/index', this.entryOptions);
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
      this.setData({ context: nextContext });
      this.syncCurrentFarmState(this.data.farms, nextContext.farmId);
      await this.loadData();
    }

    wx.showToast({ title: '已按消息上下文打开配置中心', icon: 'none' });
  },

  handleInput(event) {

    const { group, field } = event.currentTarget.dataset;
    this.setData({
      [`${group}.${field}`]: event.detail.value,
    });
  },

  async handleFarmChange(event) {
    const farm = event.detail;
    if (!farm || !farm._id) {
      return;
    }
    const context = tenantContext.switchFarm(this.data.context, farm._id);
    tenantContext.persistContext(context);
    this.setData({ context });
    this.syncCurrentFarmState(this.data.farms, farm._id);
    try {
      await this.loadData();
    } catch (error) {
      showError(error.message || '切换场区失败');
    }
  },


  selectSpecies(event) {
    const speciesCode = event.currentTarget.dataset.code;
    this.setData({
      bootstrapSpeciesCode: speciesCode,
      selectedSpeciesLabel: this.resolveSpeciesLabel(speciesCode),
      'unitForm.speciesCode': speciesCode,
      'indicatorForm.speciesCode': speciesCode,
      'stageForm.speciesCode': speciesCode,
      'ruleForm.speciesCode': speciesCode,
    }, () => {
      this.loadData().catch((error) => showError(error.message || '切换物种失败'));
    });
  },

  async bootstrapSpecies() {
    const { context, bootstrapSpeciesCode } = this.data;
    try {
      const result = await metadataService.bootstrapSpeciesAssets({
        tenantId: context.tenantId,
        farmId: context.farmId,
        speciesCode: bootstrapSpeciesCode,
      });
      const summary = result.data.summary || {};
      wx.showToast({
        title: `已导入${summary.indicatorCount || 0}项能力`,
        icon: 'success',
      });
      await this.loadData();
    } catch (error) {
      showError(error.message || '导入失败');
    }
  },

  async saveFarm() {
    const { context, bootstrapSpeciesCode, farmForm } = this.data;
    if (!farmForm.farmName) {
      showError('请填写场区名称');
      return;
    }
    try {
      const result = await farmService.createFarm({
        tenantId: context.tenantId,
        farmName: farmForm.farmName,
        region: farmForm.region,
        address: farmForm.address,
        managerName: farmForm.managerName,
        managerMobile: farmForm.managerMobile,
        lat: farmForm.lat,
        lng: farmForm.lng,
        speciesCodes: [bootstrapSpeciesCode],
      });
      const farm = result.data.farm;
      const nextContext = tenantContext.switchFarm(context, farm._id);

      tenantContext.persistContext(nextContext);
      const farmsResult = await farmService.listFarms(context.tenantId, 'ACTIVE');
      const farms = farmsResult.data.items || [];
      this.setData({
        farms,
        context: nextContext,
      });
      this.syncCurrentFarmState(farms, nextContext.farmId);
      wx.showToast({ title: '场区已创建', icon: 'success' });
      await this.loadData();
    } catch (error) {
      showError(error.message || '创建场区失败');
    }
  },

  async saveCurrentFarm() {
    const { context, currentFarm, farmForm } = this.data;
    if (!currentFarm || !context.farmId) {
      showError('请先选择一个场区');
      return;
    }
    if (!farmForm.farmName) {
      showError('请填写场区名称');
      return;
    }
    try {
      await farmService.updateFarm({
        farmId: context.farmId,
        farmName: farmForm.farmName,
        region: farmForm.region,
        address: farmForm.address,
        managerName: farmForm.managerName,
        managerMobile: farmForm.managerMobile,
        lat: farmForm.lat,
        lng: farmForm.lng,
      });
      const farmsResult = await farmService.listFarms(context.tenantId, 'ACTIVE');
      const farms = farmsResult.data.items || [];
      this.setData({ farms });
      this.syncCurrentFarmState(farms, context.farmId);
      wx.showToast({ title: '场区资料已保存', icon: 'success' });
      await this.loadData();
    } catch (error) {
      showError(error.message || '保存场区失败');
    }
  },

  async saveUnit() {
    const { context, unitForm } = this.data;
    if (!context.farmId) {
      showError('请先创建或选择场区');
      return;
    }
    if (!unitForm.unitName) {
      showError('请填写养殖单元名称');
      return;
    }
    try {
      await farmService.createUnit({
        tenantId: context.tenantId,
        farmId: context.farmId,
        unitName: unitForm.unitName,
        speciesCode: unitForm.speciesCode,
        stageCode: unitForm.stageCode,
        quantity: Number(unitForm.quantity) || 0,
        capacity: Number(unitForm.capacity) || 0,
        healthStatus: unitForm.healthStatus || 'NORMAL',
      });
      wx.showToast({ title: '单元已创建', icon: 'success' });
      this.setData({
        'unitForm.unitName': '',
        'unitForm.stageCode': '',
        'unitForm.quantity': '',
        'unitForm.capacity': '',
      });
      await this.loadData();
    } catch (error) {
      showError(error.message || '创建单元失败');
    }
  },

  async saveIndicator() {
    const { context, indicatorForm } = this.data;
    if (!indicatorForm.indicatorCode || !indicatorForm.indicatorName) {
      showError('请填写指标代号和名称');
      return;
    }
    try {
      await metadataService.upsertIndicator({
        tenantId: context.tenantId,
        speciesCode: indicatorForm.speciesCode,
        indicatorCode: indicatorForm.indicatorCode,
        indicatorName: indicatorForm.indicatorName,
        unit: indicatorForm.unit,
        groupCode: indicatorForm.groupCode,
      });
      wx.showToast({ title: '指标已保存', icon: 'success' });
      this.setData({
        'indicatorForm.indicatorCode': '',
        'indicatorForm.indicatorName': '',
        'indicatorForm.unit': '',
      });
      await this.loadData();
    } catch (error) {
      showError(error.message || '保存失败');
    }
  },

  async saveStage() {
    const { context, stageForm } = this.data;
    if (!stageForm.stageCode || !stageForm.stageName) {
      showError('请填写阶段代号和名称');
      return;
    }
    try {
      await metadataService.upsertStage({
        tenantId: context.tenantId,
        speciesCode: stageForm.speciesCode,
        stageCode: stageForm.stageCode,
        stageName: stageForm.stageName,
        sortOrder: Number(stageForm.sortOrder) || 0,
      });
      wx.showToast({ title: '阶段已保存', icon: 'success' });
      this.setData({
        'stageForm.stageCode': '',
        'stageForm.stageName': '',
      });
      await this.loadData();
    } catch (error) {
      showError(error.message || '保存失败');
    }
  },

  async saveRule() {
    const { context, ruleForm } = this.data;
    if (!ruleForm.ruleCode || !ruleForm.ruleName || !ruleForm.indicatorCode || ruleForm.thresholdValue === '') {
      showError('请填写完整规则信息');
      return;
    }
    try {
      await metadataService.upsertAlertRule({
        tenantId: context.tenantId,
        farmId: context.farmId,
        speciesCode: ruleForm.speciesCode,
        ruleCode: ruleForm.ruleCode,
        ruleName: ruleForm.ruleName,
        severity: ruleForm.severity,
        suggestion: ruleForm.suggestion,
        notifyRoles: ['OWNER', 'MANAGER', 'TECHNICIAN'],
        condition: {
          indicatorCode: ruleForm.indicatorCode,
          operator: ruleForm.operator,
          thresholdValue: Number(ruleForm.thresholdValue),
        },
      });
      wx.showToast({ title: '规则已保存', icon: 'success' });
      this.setData({
        'ruleForm.ruleCode': '',
        'ruleForm.ruleName': '',
        'ruleForm.thresholdValue': '',
        'ruleForm.suggestion': '',
      });
      await this.loadData();
    } catch (error) {
      showError(error.message || '保存失败');
    }
  },
});
