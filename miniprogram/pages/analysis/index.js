const sessionService = require('../../services/session');
const analysisService = require('../../services/analysis');
const metadataService = require('../../services/metadata');
const tenantContext = require('../../utils/tenant-context');
const permission = require('../../utils/permission');
const { showError } = require('../../services/cloud');

const COST_TYPE_OPTIONS = [
  { code: 'feed', label: '饲料' },
  { code: 'medicine', label: '药品' },
  { code: 'labor', label: '人工' },
];

const COST_TYPE_LABEL_MAP = COST_TYPE_OPTIONS.reduce((result, item) => {
  result[item.code] = item.label;
  return result;
}, {});

const SOURCE_LABEL_MAP = {
  manual: '人工录入',
  market: '市场同步',
  import: '批量导入',
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

function getFarmPickerState(farms = [], farmId = '') {
  const farmLabels = farms.map((item) => item.farmName || item.displayName || '未命名场区');
  const matchedIndex = farms.findIndex((item) => item._id === farmId);
  return {
    farmLabels,
    currentFarmIndex: matchedIndex > -1 ? matchedIndex : 0,
  };
}


function getSpeciesLabel(speciesCode = '', templates = []) {
  return metadataService.resolveSpeciesLabel(speciesCode, templates);
}


function getCostTypeLabel(costType = '') {
  return COST_TYPE_LABEL_MAP[costType] || costType || '其他成本';
}

function getSourceLabel(source = '') {
  return SOURCE_LABEL_MAP[source] || (source ? '系统同步' : '人工录入');
}

function ensureCanManage(page) {
  if (page && page.data && page.data.canManage) {
    return true;
  }
  showError('仅场长或老板可执行该操作');
  return false;
}

function buildSpeciesState(speciesConfigs = [], templates = [], farmId = '', preferredSpeciesCode = '') {
  const speciesOptions = metadataService.buildSpeciesOptionsFromTenantConfigs(
    speciesConfigs,
    templates,
    farmId,
    [preferredSpeciesCode],
  );
  const activeSpeciesCode = metadataService.pickTenantSpeciesCode(
    speciesConfigs,
    templates,
    farmId,
    preferredSpeciesCode,
  );
  return {
    speciesOptions,
    activeSpeciesCode,
    currentSpeciesLabel: getSpeciesLabel(activeSpeciesCode, templates),
    'snapshotForm.speciesCode': activeSpeciesCode,
    'costForm.speciesCode': activeSpeciesCode,
    'priceForm.speciesCode': activeSpeciesCode,
  };
}

Page({
  onLoad(options) {
    this.entryOptions = options || {};
  },

  data: {
    session: null,
    farms: [],
    farmLabels: [],
    currentFarmIndex: 0,
    context: {},
    templates: [],
    speciesConfigs: [],
    snapshots: [],
    latest: null,
    costs: [],
    prices: [],
    canManage: false,
    speciesOptions: [],

    costTypeOptions: COST_TYPE_OPTIONS,
    activeSpeciesCode: '',
    currentSpeciesLabel: '未选择',
    snapshotForm: {
      speciesCode: '',
      snapshotDate: today(),
      note: '',
    },
    costForm: {
      speciesCode: '',
      costType: 'feed',
      amount: '',
      bizDate: today(),
      note: '',
    },
    priceForm: {
      speciesCode: '',
      priceDate: today(),
      price: '',
      productName: '',
    },
  },


  async onShow() {
    try {
      await sessionService.bootstrapTenantPage(this, {
        initOptions: { includeSpeciesTemplates: true },
        pagePath: '/pages/analysis/index',
        onPageReady: async (pageState) => {
          const configsResult = await metadataService.listTenantSpeciesConfigs(pageState.tenantId);
          const speciesConfigs = ((configsResult || {}).data || {}).items || [];
          const speciesState = buildSpeciesState(
            speciesConfigs,
            pageState.speciesTemplates,
            pageState.context.farmId,
            this.data.snapshotForm.speciesCode,
          );
          this.setData({
            session: pageState.session,
            farms: pageState.farms,
            context: pageState.context,
            templates: pageState.speciesTemplates,
            speciesConfigs,
            canManage: permission.canManageTenant(pageState.session),
            ...speciesState,
            ...getFarmPickerState(pageState.farms, pageState.context.farmId),
          });
          await this.loadAnalysis();
        },
        onIntent: async (intent) => this.consumeMessageIntent(intent),
      });
    } catch (error) {
      showError(error.message || '经营分析加载失败');
    }
  },


  async loadAnalysis() {
    const { context, snapshotForm, templates } = this.data;
    const speciesCode = snapshotForm.speciesCode;
    const [profitResult, costsResult, pricesResult] = await Promise.all([
      analysisService.getProfitOverview({
        tenantId: context.tenantId,
        farmId: context.farmId,
        speciesCode,
        limit: 20,
      }),
      analysisService.listCostLedger({
        tenantId: context.tenantId,
        farmId: context.farmId,
        speciesCode,
        limit: 20,
      }),
      analysisService.listMarketPrices({
        tenantId: context.tenantId,
        speciesCode,
        limit: 20,
      }),
    ]);

    const latestRaw = profitResult.data.latest || null;
    const snapshots = (profitResult.data.items || []).map((item) => ({
      ...item,
      speciesLabel: getSpeciesLabel(item.speciesCode, templates),
    }));
    const latest = latestRaw ? { ...latestRaw, speciesLabel: getSpeciesLabel(latestRaw.speciesCode, templates) } : null;
    const costs = (costsResult.data.items || []).map((item) => ({
      ...item,
      speciesLabel: getSpeciesLabel(item.speciesCode, templates),
      costTypeLabel: getCostTypeLabel(item.costType),
      noteText: item.note || '常规记录',
    }));
    const prices = (pricesResult.data.items || []).map((item) => ({
      ...item,
      speciesLabel: getSpeciesLabel(item.speciesCode, templates),
      productDisplay: item.productName || getSpeciesLabel(item.speciesCode, templates),
      sourceLabel: getSourceLabel(item.source),
    }));

    this.setData({
      snapshots,
      latest,
      costs,
      prices,
      activeSpeciesCode: speciesCode,
      currentSpeciesLabel: getSpeciesLabel(speciesCode, templates),
    });
  },

  async consumeMessageIntent(intentPayload) {
    const intent = intentPayload || sessionService.consumePageIntent('/pages/analysis/index', this.entryOptions);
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
      const speciesState = buildSpeciesState(
        this.data.speciesConfigs,
        this.data.templates,
        nextContext.farmId,
        this.data.activeSpeciesCode || this.data.snapshotForm.speciesCode,
      );
      tenantContext.persistContext(nextContext);
      this.setData({
        context: nextContext,
        ...speciesState,
        ...getFarmPickerState(this.data.farms, nextContext.farmId),
      });
      await this.loadAnalysis();
    }


    wx.showToast({ title: '已按消息上下文打开经营分析', icon: 'none' });
  },

  async handleFarmPickerChange(event) {

    const index = Number(event.detail.value);
    const farm = this.data.farms[index];
    if (!farm) {
      return;
    }

    const context = tenantContext.switchFarm(this.data.context, farm._id);
    const speciesState = buildSpeciesState(
      this.data.speciesConfigs,
      this.data.templates,
      farm._id,
      this.data.snapshotForm.speciesCode,
    );
    tenantContext.persistContext(context);
    this.setData({
      context,
      currentFarmIndex: index,
      ...speciesState,
    });

    try {
      await this.loadAnalysis();
    } catch (error) {
      showError(error.message || '切换场区失败');
    }
  },


  handleInput(event) {
    const { group, field } = event.currentTarget.dataset;
    this.setData({
      [`${group}.${field}`]: event.detail.value,
    });
  },

  selectSpecies(event) {
    const speciesCode = event.currentTarget.dataset.code;
    if (!speciesCode || speciesCode === this.data.activeSpeciesCode) {
      return;
    }

    this.setData({
      activeSpeciesCode: speciesCode,
      currentSpeciesLabel: getSpeciesLabel(speciesCode, this.data.templates),
      'snapshotForm.speciesCode': speciesCode,
      'costForm.speciesCode': speciesCode,
      'priceForm.speciesCode': speciesCode,
    }, () => {

      if (this.data.context.tenantId) {
        this.loadAnalysis().catch((error) => showError(error.message || '切换物种失败'));
      }
    });
  },

  selectCostType(event) {
    const costType = event.currentTarget.dataset.code;
    this.setData({
      'costForm.costType': costType,
    });
  },

  async submitCost() {
    const { context, costForm } = this.data;
    if (!ensureCanManage(this)) {
      return;
    }
    if (!costForm.amount) {
      showError('请填写成本金额');
      return;
    }
    try {
      await analysisService.writeCostLedger({
        tenantId: context.tenantId,
        farmId: context.farmId,
        speciesCode: costForm.speciesCode,
        costType: costForm.costType,
        amount: Number(costForm.amount) || 0,
        bizDate: costForm.bizDate,
        note: costForm.note,
      });
      wx.showToast({ title: '成本已记录', icon: 'success' });
      this.setData({ 'costForm.amount': '', 'costForm.note': '' });
      await this.loadAnalysis();
    } catch (error) {
      showError(error.message || '成本保存失败');
    }
  },

  async submitPrice() {
    const { context, priceForm } = this.data;
    if (!ensureCanManage(this)) {
      return;
    }
    if (!priceForm.price) {
      showError('请填写销售单价');
      return;
    }
    try {
      await analysisService.writeMarketPrice({
        tenantId: context.tenantId,
        speciesCode: priceForm.speciesCode,
        priceDate: priceForm.priceDate,
        price: Number(priceForm.price) || 0,
        productName: priceForm.productName,
        source: 'manual',
      });
      wx.showToast({ title: '行情已记录', icon: 'success' });
      this.setData({ 'priceForm.price': '', 'priceForm.productName': '' });
      await this.loadAnalysis();
    } catch (error) {
      showError(error.message || '行情保存失败');
    }
  },

  async generateSnapshot() {
    const { context, snapshotForm } = this.data;
    if (!ensureCanManage(this)) {
      return;
    }
    if (!snapshotForm.snapshotDate) {
      showError('请填写快照日期');
      return;
    }
    try {
      await analysisService.generateProfitSnapshot({
        tenantId: context.tenantId,
        farmId: context.farmId,
        speciesCode: snapshotForm.speciesCode,
        snapshotDate: snapshotForm.snapshotDate,
        note: snapshotForm.note,
      });
      wx.showToast({ title: '利润快照已生成', icon: 'success' });
      await this.loadAnalysis();
    } catch (error) {
      showError(error.message || '生成失败');
    }
  },
});
