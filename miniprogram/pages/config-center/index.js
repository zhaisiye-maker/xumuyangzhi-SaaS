const sessionService = require('../../services/session');
const metadataService = require('../../services/metadata');
const farmService = require('../../services/farm');
const tenantContext = require('../../utils/tenant-context');
const permission = require('../../utils/permission');
const { showError } = require('../../services/cloud');

const SPECIES_LABEL_MAP = {
  pig: '猪',
  cattle: '牛',
  sheep: '羊',
  poultry: '鸡',
  shrimp: '虾',
  fish: '鱼',
};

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
    selectedSpeciesLabel: SPECIES_LABEL_MAP.pig,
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
      indicatorCode: 'temperature',
      operator: 'GT',
      thresholdValue: '',
      severity: 'MEDIUM',
      suggestion: '',
    },
  },

  resolveSpeciesLabel(speciesCode, templates = this.data.templates) {
    const target = (templates || []).find((item) => item.speciesCode === speciesCode);
    return (target && (target.displayName || target.speciesCode)) || SPECIES_LABEL_MAP[speciesCode] || speciesCode || '未选择';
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
      const session = await sessionService.fetchSession();
      const context = tenantContext.readContext();
      const tenantId = context.tenantId || session.currentTenantId;
      const farmsResult = await farmService.listFarms(tenantId, 'ACTIVE');
      const farms = farmsResult.data.items || [];
      const nextContext = {
        tenantId,
        farmId: context.farmId || (farms[0] && farms[0]._id) || '',
        unitId: context.unitId || '',
      };
      tenantContext.persistContext(nextContext);
      this.setData({
        session,
        farms,
        context: nextContext,
        roleLabel: permission.roleLabel(permission.getRole(session)),
        canManage: permission.canManageTenant(session),
      });
      this.syncCurrentFarmState(farms, nextContext.farmId);
      await this.loadData();
    } catch (error) {
      showError(error.message || '配置中心加载失败');
    }
  },

  async loadData() {
    const { context, indicatorForm, bootstrapSpeciesCode, farms } = this.data;
    const tenantId = context.tenantId;
    const speciesCode = indicatorForm.speciesCode;
    const [templatesResult, configsResult, indicatorsResult, stagesResult, rulesResult, unitsResult] = await Promise.all([
      metadataService.listSpeciesTemplates(),
      metadataService.listTenantSpeciesConfigs(tenantId),
      metadataService.listIndicators(tenantId, speciesCode),
      metadataService.listStages(tenantId, speciesCode),
      metadataService.listAlertRules(tenantId, context.farmId),
      farmService.listUnits({ tenantId, farmId: context.farmId, status: 'ACTIVE' }),
    ]);

    const templates = templatesResult.data.items || [];
    const configs = configsResult.data.items || [];

    this.setData({
      templates,
      configs,
      indicators: indicatorsResult.data.items || [],
      stages: stagesResult.data.items || [],
      rules: rulesResult.data.items || [],
      units: unitsResult.data.items || [],
      selectedSpeciesLabel: this.resolveSpeciesLabel(bootstrapSpeciesCode, templates),
      enabledSpeciesLabel: this.resolveEnabledSpeciesLabel(configs, templates),
      currentFarmName: this.resolveFarmName(farms, context.farmId),
    });
  },

  handleInput(event) {
    const { group, field } = event.currentTarget.dataset;
    this.setData({
      [`${group}.${field}`]: event.detail.value,
    });
  },

  handleFarmChange(event) {
    const farm = event.detail;
    const context = { ...this.data.context, farmId: farm._id };
    tenantContext.persistContext(context);
    this.setData({ context });
    this.syncCurrentFarmState(this.data.farms, farm._id);
    this.loadData();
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
      this.loadData();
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
      const nextContext = { ...context, farmId: farm._id };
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
