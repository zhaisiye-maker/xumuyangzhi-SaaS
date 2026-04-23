const sessionService = require('../../services/session');
const analysisService = require('../../services/analysis');
const farmService = require('../../services/farm');
const tenantContext = require('../../utils/tenant-context');
const { showError } = require('../../services/cloud');

const SPECIES_OPTIONS = [
  { code: 'pig', label: '猪' },
  { code: 'cattle', label: '牛' },
  { code: 'sheep', label: '羊' },
  { code: 'poultry', label: '鸡' },
];

const COST_TYPE_OPTIONS = [
  { code: 'feed', label: '饲料' },
  { code: 'medicine', label: '药品' },
  { code: 'labor', label: '人工' },
];

const SPECIES_LABEL_MAP = SPECIES_OPTIONS.reduce((result, item) => {
  result[item.code] = item.label;
  return result;
}, {});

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
  const currentIndex = Math.max(farms.findIndex((item) => item._id === farmId), 0);
  return {
    farmLabels,
    currentFarmIndex: currentIndex,
  };
}

function getSpeciesLabel(speciesCode = '') {
  return SPECIES_LABEL_MAP[speciesCode] || speciesCode || '全部物种';
}

function getCostTypeLabel(costType = '') {
  return COST_TYPE_LABEL_MAP[costType] || costType || '其他成本';
}

function getSourceLabel(source = '') {
  return SOURCE_LABEL_MAP[source] || (source ? '系统同步' : '人工录入');
}

Page({
  data: {
    session: null,
    farms: [],
    farmLabels: [],
    currentFarmIndex: 0,
    context: {},
    snapshots: [],
    latest: null,
    costs: [],
    prices: [],
    speciesOptions: SPECIES_OPTIONS,
    costTypeOptions: COST_TYPE_OPTIONS,
    activeSpeciesCode: 'pig',
    currentSpeciesLabel: SPECIES_LABEL_MAP.pig,
    snapshotForm: {
      speciesCode: 'pig',
      snapshotDate: today(),
      note: '',
    },
    costForm: {
      speciesCode: 'pig',
      costType: 'feed',
      amount: '',
      bizDate: today(),
      note: '',
    },
    priceForm: {
      speciesCode: 'pig',
      priceDate: today(),
      price: '',
      productName: '',
    },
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
      const activeSpeciesCode = this.data.snapshotForm.speciesCode;
      tenantContext.persistContext(nextContext);
      this.setData({
        session,
        farms,
        context: nextContext,
        activeSpeciesCode,
        currentSpeciesLabel: getSpeciesLabel(activeSpeciesCode),
        ...getFarmPickerState(farms, nextContext.farmId),
      });
      await this.loadAnalysis();
    } catch (error) {
      showError(error.message || '经营分析加载失败');
    }
  },

  async loadAnalysis() {
    const { context, snapshotForm } = this.data;
    const speciesCode = snapshotForm.speciesCode;
    const [profitResult, costsResult, pricesResult] = await Promise.all([
      analysisService.getProfitOverview({
        tenantId: context.tenantId,
        farmId: context.farmId,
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
      speciesLabel: getSpeciesLabel(item.speciesCode),
    }));
    const latest = latestRaw ? { ...latestRaw, speciesLabel: getSpeciesLabel(latestRaw.speciesCode) } : null;
    const costs = (costsResult.data.items || []).map((item) => ({
      ...item,
      speciesLabel: getSpeciesLabel(item.speciesCode),
      costTypeLabel: getCostTypeLabel(item.costType),
      noteText: item.note || '常规记录',
    }));
    const prices = (pricesResult.data.items || []).map((item) => ({
      ...item,
      speciesLabel: getSpeciesLabel(item.speciesCode),
      productDisplay: item.productName || getSpeciesLabel(item.speciesCode),
      sourceLabel: getSourceLabel(item.source),
    }));

    this.setData({
      snapshots,
      latest,
      costs,
      prices,
      activeSpeciesCode: speciesCode,
      currentSpeciesLabel: getSpeciesLabel(speciesCode),
    });
  },

  async handleFarmPickerChange(event) {
    const index = Number(event.detail.value);
    const farm = this.data.farms[index];
    if (!farm) {
      return;
    }

    const context = { ...this.data.context, farmId: farm._id };
    tenantContext.persistContext(context);
    this.setData({ context, currentFarmIndex: index });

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
      currentSpeciesLabel: getSpeciesLabel(speciesCode),
      'snapshotForm.speciesCode': speciesCode,
      'costForm.speciesCode': speciesCode,
      'priceForm.speciesCode': speciesCode,
    }, () => {
      if (this.data.context.tenantId) {
        this.loadAnalysis();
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
