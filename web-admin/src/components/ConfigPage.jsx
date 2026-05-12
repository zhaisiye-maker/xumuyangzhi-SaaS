import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Blocks,
  Factory,
  LoaderCircle,
  RefreshCcw,
  ShieldCheck,
  Sprout,
} from 'lucide-react';
import {
  bootstrapSpeciesAssets,
  createFarm,
  createUnit,
  listAlertRules,
  listIndicators,
  listStages,
  listTenantSpeciesConfigs,
  listUnits,
  upsertAlertRule,
  upsertIndicator,
  upsertStage,
  upsertTenantSpeciesConfig,
  updateFarm,
  updateUnit,
} from '../services/api';

const GROUP_OPTIONS = [
  { value: 'environment', label: '环境类' },
  { value: 'production', label: '生产类' },
  { value: 'sign', label: '体征类' },
];

const OPERATOR_OPTIONS = [
  { value: 'GT', label: '>' },
  { value: 'GTE', label: '>=' },
  { value: 'LT', label: '<' },
  { value: 'LTE', label: '<=' },
  { value: 'EQ', label: '=' },
];

const SEVERITY_OPTIONS = [
  { value: 'HIGH', label: '高风险' },
  { value: 'MEDIUM', label: '中风险' },
  { value: 'LOW', label: '低风险' },
];

const UNIT_STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'ACTIVE / 启用' },
  { value: 'ARCHIVED', label: 'ARCHIVED / 归档' },
];

const UNIT_HEALTH_OPTIONS = [
  { value: 'NORMAL', label: 'NORMAL / 正常' },
  { value: 'ATTENTION', label: 'ATTENTION / 关注' },
  { value: 'CRITICAL', label: 'CRITICAL / 高风险' },
];

const ConfigSpeciesActionsPanel = lazy(() => import('./ConfigSpeciesActionsPanel'));
const ConfigWritePanel = lazy(() => import('./ConfigWritePanel'));

function resolveSpeciesLabel(speciesCode = '', templates = []) {
  const target = templates.find((item) => item.speciesCode === speciesCode);
  return target?.displayName || speciesCode || '未选择物种';
}

function buildSpeciesOptions(configs = [], templates = [], farmId = '') {
  const optionMap = new Map();
  (configs || []).forEach((item) => {
    if (item.enabled === false || !item.speciesCode) {
      return;
    }
    if (farmId && Array.isArray(item.farmIds) && item.farmIds.length && !item.farmIds.includes(farmId)) {
      return;
    }
    if (!optionMap.has(item.speciesCode)) {
      optionMap.set(item.speciesCode, {
        code: item.speciesCode,
        label: item.displayName || resolveSpeciesLabel(item.speciesCode, templates),
      });
    }
  });
  return Array.from(optionMap.values());
}


function createFarmForm(source = {}) {
  const location = source.location || {};
  return {
    farmName: source.farmName || '',
    region: source.region || '',
    address: source.address || '',
    managerName: source.managerName || '',
    managerMobile: source.managerMobile || '',
    lat: location.lat === undefined || location.lat === null ? '' : String(location.lat),
    lng: location.lng === undefined || location.lng === null ? '' : String(location.lng),
  };
}

function createUnitDraft(speciesCode = '') {
  return {
    unitId: '',
    unitName: '',
    speciesCode,
    stageCode: '',
    quantity: '',
    capacity: '',
    healthStatus: 'NORMAL',
    status: 'ACTIVE',
  };
}

function createIndicatorDraft(speciesCode = '') {
  return {
    speciesCode,
    indicatorCode: '',
    indicatorName: '',
    unit: '',
    groupCode: 'environment',
  };
}

function createStageDraft(speciesCode = '') {
  return {
    speciesCode,
    stageCode: '',
    stageName: '',
    sortOrder: '10',
  };
}

function createRuleDraft(speciesCode = '', indicatorCode = '') {
  return {
    speciesCode,
    ruleCode: '',
    ruleName: '',
    indicatorCode,
    operator: 'GT',
    thresholdValue: '',
    severity: 'MEDIUM',
    suggestion: '',
    enabled: true,
  };
}

export default function ConfigPage({ session, workspace, templates = [], busy = false, onRefresh }) {
  const tenantId = session?.currentTenantId || '';
  const platformMode = !!session?.platformAccess?.enabled;
  const currentRole = session?.currentMembership?.role || '';
  const canManage = ['OWNER', 'MANAGER'].includes(currentRole);
  const [farms, setFarms] = useState(workspace?.farms || []);
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [speciesConfigs, setSpeciesConfigs] = useState([]);
  const [speciesOptions, setSpeciesOptions] = useState([]);
  const [selectedSpeciesCode, setSelectedSpeciesCode] = useState('');
  const [units, setUnits] = useState([]);
  const [indicators, setIndicators] = useState([]);
  const [stages, setStages] = useState([]);
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [farmDraft, setFarmDraft] = useState(() => createFarmForm());
  const [newFarmDraft, setNewFarmDraft] = useState(() => createFarmForm());
  const [bootstrapSpeciesCode, setBootstrapSpeciesCode] = useState(templates[0]?.speciesCode || '');
  const [unitDraft, setUnitDraft] = useState(() => createUnitDraft(''));
  const [indicatorDraft, setIndicatorDraft] = useState(() => createIndicatorDraft(''));
  const [stageDraft, setStageDraft] = useState(() => createStageDraft(''));
  const [ruleDraft, setRuleDraft] = useState(() => createRuleDraft(''));

  const currentFarm = useMemo(
    () => farms.find((item) => item._id === selectedFarmId) || null,
    [farms, selectedFarmId],
  );

  useEffect(() => {
    setFarms(workspace?.farms || []);
  }, [workspace?.farms]);

  useEffect(() => {
    if (!selectedFarmId && (workspace?.farms || [])[0]?._id) {
      setSelectedFarmId((workspace?.farms || [])[0]._id);
    }
  }, [workspace?.farms, selectedFarmId]);

  useEffect(() => {
    setFarmDraft(createFarmForm(currentFarm || {}));
  }, [currentFarm]);

  useEffect(() => {
    if (!bootstrapSpeciesCode && templates[0]?.speciesCode) {
      setBootstrapSpeciesCode(templates[0].speciesCode);
    }
  }, [templates, bootstrapSpeciesCode]);

  async function loadConfigData() {

    if (!tenantId || !selectedFarmId) {
      setSpeciesConfigs([]);
      setUnits([]);
      setIndicators([]);
      setStages([]);
      setRules([]);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const configsResult = await listTenantSpeciesConfigs(tenantId);
      const nextConfigs = configsResult.items || [];
      const nextSpeciesOptions = buildSpeciesOptions(nextConfigs, templates, selectedFarmId, selectedSpeciesCode || bootstrapSpeciesCode);
      const nextSpeciesCode = nextSpeciesOptions.find((item) => item.code === selectedSpeciesCode)?.code
        || nextSpeciesOptions[0]?.code
        || bootstrapSpeciesCode;
      const [unitsResult, indicatorsResult, stagesResult, rulesResult] = await Promise.all([
        listUnits({ tenantId, farmId: selectedFarmId, limit: 200 }),
        listIndicators({ tenantId, speciesCode: nextSpeciesCode, limit: 100 }),
        listStages({ tenantId, speciesCode: nextSpeciesCode, limit: 100 }),
        listAlertRules({ tenantId, farmId: selectedFarmId, limit: 100 }),
      ]);

      const nextIndicators = indicatorsResult.items || [];
      const fallbackIndicatorCode = nextIndicators[0]?.indicatorCode || '';

      setSpeciesConfigs(nextConfigs);
      setSpeciesOptions(nextSpeciesOptions);
      setSelectedSpeciesCode(nextSpeciesCode);
      setUnits(unitsResult.items || []);

      setIndicators(nextIndicators);
      setStages(stagesResult.items || []);
      setRules(rulesResult.items || []);
      setUnitDraft((current) => ({
        ...current,
        speciesCode: current.unitId ? current.speciesCode : nextSpeciesCode,
      }));
      setIndicatorDraft((current) => ({
        ...current,
        speciesCode: current.indicatorCode ? current.speciesCode : nextSpeciesCode,
      }));
      setStageDraft((current) => ({
        ...current,
        speciesCode: current.stageCode ? current.speciesCode : nextSpeciesCode,
      }));
      setRuleDraft((current) => ({
        ...current,
        speciesCode: current.ruleCode ? current.speciesCode : nextSpeciesCode,
        indicatorCode: current.indicatorCode || fallbackIndicatorCode,
      }));
    } catch (nextError) {
      setError(nextError.message || '配置中心读取失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadConfigData();
  }, [tenantId, selectedFarmId, selectedSpeciesCode, templates]);

  function resetFeedback() {
    setError('');
    setSuccess('');
  }

  async function refreshWorkspaceAndData(message, withWorkspaceRefresh = false) {
    await Promise.allSettled([
      loadConfigData(),
      withWorkspaceRefresh && typeof onRefresh === 'function' ? onRefresh() : Promise.resolve(),
    ]);
    setSuccess(message);
  }

  async function handleCreateFarm() {
    if (!canManage || !tenantId) {
      return;
    }
    if (!newFarmDraft.farmName.trim()) {
      setError('请先填写场区名称');
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      const result = await createFarm({
        tenantId,
        farmName: newFarmDraft.farmName.trim(),
        region: newFarmDraft.region.trim(),
        address: newFarmDraft.address.trim(),
        managerName: newFarmDraft.managerName.trim(),
        managerMobile: newFarmDraft.managerMobile.trim(),
        lat: newFarmDraft.lat.trim(),
        lng: newFarmDraft.lng.trim(),
        speciesCodes: bootstrapSpeciesCode ? [bootstrapSpeciesCode] : [],
      });
      const nextFarm = result.farm;
      setSelectedFarmId(nextFarm?._id || '');
      setNewFarmDraft(createFarmForm());
      await refreshWorkspaceAndData('新场区已创建，并已切换到该场区继续配置。', true);
    } catch (nextError) {
      setError(nextError.message || '创建场区失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateFarm() {
    if (!canManage || !selectedFarmId) {
      return;
    }
    if (!farmDraft.farmName.trim()) {
      setError('请先填写场区名称');
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      await updateFarm({
        farmId: selectedFarmId,
        farmName: farmDraft.farmName.trim(),
        region: farmDraft.region.trim(),
        address: farmDraft.address.trim(),
        managerName: farmDraft.managerName.trim(),
        managerMobile: farmDraft.managerMobile.trim(),
        lat: farmDraft.lat.trim(),
        lng: farmDraft.lng.trim(),
      });
      await refreshWorkspaceAndData('当前场区资料已保存。', true);
    } catch (nextError) {
      setError(nextError.message || '保存场区资料失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleBootstrapSpecies() {
    if (!canManage || !tenantId || !selectedFarmId || !bootstrapSpeciesCode) {
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      await bootstrapSpeciesAssets({
        tenantId,
        farmId: selectedFarmId,
        speciesCode: bootstrapSpeciesCode,
      });
      await refreshWorkspaceAndData(`已把 ${resolveSpeciesLabel(bootstrapSpeciesCode, templates)} 能力包导入当前场区。`);
    } catch (nextError) {
      setError(nextError.message || '导入能力包失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleSpeciesConfig(item) {
    if (!canManage || !tenantId || !item?.speciesCode) {
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      const nextFarmIds = Array.from(new Set([...(item.farmIds || []), selectedFarmId].filter(Boolean)));
      await upsertTenantSpeciesConfig({
        tenantId,
        speciesCode: item.speciesCode,
        displayName: item.displayName || resolveSpeciesLabel(item.speciesCode, templates),
        enabled: item.enabled === false,
        farmIds: nextFarmIds,
        stageCodes: item.stageCodes || [],
        indicatorCodes: item.indicatorCodes || [],
        config: item.config || {},
      });
      await refreshWorkspaceAndData(`${resolveSpeciesLabel(item.speciesCode, templates)} 已${item.enabled === false ? '启用' : '停用'}。`);
    } catch (nextError) {
      setError(nextError.message || '物种配置更新失败');
    } finally {
      setSaving(false);
    }
  }

  function clearUnitDraft() {
    setUnitDraft(createUnitDraft(selectedSpeciesCode));
  }

  function loadUnitIntoDraft(item = {}) {
    resetFeedback();
    setUnitDraft({
      unitId: item._id || '',
      unitName: item.unitName || '',
      speciesCode: item.speciesCode || selectedSpeciesCode,
      stageCode: item.stageCode || '',
      quantity: item.quantity === 0 || item.quantity ? String(item.quantity) : '',
      capacity: item.capacity === 0 || item.capacity ? String(item.capacity) : '',
      healthStatus: item.healthStatus || 'NORMAL',
      status: item.status || 'ACTIVE',
    });
  }

  async function handleSaveUnit() {
    if (!canManage || !tenantId || !selectedFarmId) {
      return;
    }
    if (!unitDraft.unitName.trim()) {
      setError('请先填写养殖单元名称');
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      const payload = {
        tenantId,
        farmId: selectedFarmId,
        unitName: unitDraft.unitName.trim(),
        speciesCode: unitDraft.speciesCode,
        stageCode: unitDraft.stageCode.trim(),
        quantity: Number(unitDraft.quantity) || 0,
        capacity: Number(unitDraft.capacity) || 0,
        healthStatus: unitDraft.healthStatus,
        status: unitDraft.status,
      };
      if (unitDraft.unitId) {
        await updateUnit({ unitId: unitDraft.unitId, ...payload });
      } else {
        await createUnit(payload);
      }
      clearUnitDraft();
      await refreshWorkspaceAndData(unitDraft.unitId ? '养殖单元已更新。' : '养殖单元已创建。', true);
    } catch (nextError) {
      setError(nextError.message || '单元保存失败');
    } finally {
      setSaving(false);
    }
  }

  function loadIndicatorIntoDraft(item = {}) {
    resetFeedback();
    setIndicatorDraft({
      speciesCode: item.speciesCode || selectedSpeciesCode,
      indicatorCode: item.indicatorCode || '',
      indicatorName: item.indicatorName || '',
      unit: item.unit || '',
      groupCode: item.groupCode || 'environment',
    });
  }

  async function handleSaveIndicator() {
    if (!canManage || !tenantId) {
      return;
    }
    if (!indicatorDraft.indicatorCode.trim() || !indicatorDraft.indicatorName.trim()) {
      setError('请先填写指标代号和指标名称');
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      await upsertIndicator({
        tenantId,
        speciesCode: indicatorDraft.speciesCode,
        indicatorCode: indicatorDraft.indicatorCode.trim(),
        indicatorName: indicatorDraft.indicatorName.trim(),
        unit: indicatorDraft.unit.trim(),
        groupCode: indicatorDraft.groupCode,
      });
      setIndicatorDraft(createIndicatorDraft(selectedSpeciesCode));
      await refreshWorkspaceAndData('指标定义已保存。');
    } catch (nextError) {
      setError(nextError.message || '指标保存失败');
    } finally {
      setSaving(false);
    }
  }

  function loadStageIntoDraft(item = {}) {
    resetFeedback();
    setStageDraft({
      speciesCode: item.speciesCode || selectedSpeciesCode,
      stageCode: item.stageCode || '',
      stageName: item.stageName || '',
      sortOrder: item.sortOrder === 0 || item.sortOrder ? String(item.sortOrder) : '10',
    });
  }

  async function handleSaveStage() {
    if (!canManage || !tenantId) {
      return;
    }
    if (!stageDraft.stageCode.trim() || !stageDraft.stageName.trim()) {
      setError('请先填写阶段代号和阶段名称');
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      await upsertStage({
        tenantId,
        speciesCode: stageDraft.speciesCode,
        stageCode: stageDraft.stageCode.trim(),
        stageName: stageDraft.stageName.trim(),
        sortOrder: Number(stageDraft.sortOrder) || 0,
      });
      setStageDraft(createStageDraft(selectedSpeciesCode));
      await refreshWorkspaceAndData('阶段定义已保存。');
    } catch (nextError) {
      setError(nextError.message || '阶段保存失败');
    } finally {
      setSaving(false);
    }
  }

  function loadRuleIntoDraft(item = {}) {
    resetFeedback();
    setRuleDraft({
      speciesCode: item.speciesCode || selectedSpeciesCode,
      ruleCode: item.ruleCode || '',
      ruleName: item.ruleName || '',
      indicatorCode: item.condition?.indicatorCode || indicators[0]?.indicatorCode || '',
      operator: item.condition?.operator || 'GT',
      thresholdValue: item.condition?.thresholdValue === 0 || item.condition?.thresholdValue
        ? String(item.condition.thresholdValue)
        : '',
      severity: item.severity || 'MEDIUM',
      suggestion: item.suggestion || '',
      enabled: item.enabled !== false,
    });
  }

  async function handleSaveRule() {
    if (!canManage || !tenantId || !selectedFarmId) {
      return;
    }
    if (!ruleDraft.ruleCode.trim() || !ruleDraft.ruleName.trim() || !ruleDraft.indicatorCode || ruleDraft.thresholdValue === '') {
      setError('请先填写完整规则信息');
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      await upsertAlertRule({
        tenantId,
        farmId: selectedFarmId,
        speciesCode: ruleDraft.speciesCode,
        ruleCode: ruleDraft.ruleCode.trim(),
        ruleName: ruleDraft.ruleName.trim(),
        severity: ruleDraft.severity,
        enabled: ruleDraft.enabled,
        suggestion: ruleDraft.suggestion.trim(),
        notifyRoles: ['OWNER', 'MANAGER', 'TECHNICIAN'],
        condition: {
          indicatorCode: ruleDraft.indicatorCode,
          operator: ruleDraft.operator,
          thresholdValue: Number(ruleDraft.thresholdValue),
        },
      });
      setRuleDraft(createRuleDraft(selectedSpeciesCode, indicators[0]?.indicatorCode || ''));
      await refreshWorkspaceAndData('预警规则已保存。');
    } catch (nextError) {
      setError(nextError.message || '规则保存失败');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-wrap">
      {platformMode ? (
        <section className="drill-banner panel-card">
          <div>
            <p className="panel-label">DRILL-DOWN MODE</p>
            <h4>当前正在查看租户配置中心</h4>
            <p>这里修改的场区、单元、物种和规则，会直接影响监控录数、预警判定与经营分析结果。</p>
          </div>
        </section>
      ) : null}

      {error ? (
        <section className="toast-error panel-card">
          <strong>配置操作提示</strong>
          <p>{error}</p>
        </section>
      ) : null}

      {success ? (
        <section className="toast-success panel-card">
          <strong>操作已完成</strong>
          <p>{success}</p>
        </section>
      ) : null}

      <section className="metric-grid">
        <article className="metric-card">
          <span>场区数量</span>
          <strong>{farms.length}</strong>
          <small>当前租户已接入的场区</small>
        </article>
        <article className="metric-card">
          <span>养殖单元</span>
          <strong>{units.length}</strong>
          <small>当前场区的单元与容量基数</small>
        </article>
        <article className="metric-card">
          <span>启用物种</span>
          <strong>{speciesConfigs.filter((item) => item.enabled !== false).length}</strong>
          <small>会参与分析、监控与预警</small>
        </article>
        <article className="metric-card">
          <span>预警规则</span>
          <strong>{rules.length}</strong>
          <small>当前场区下可命中的规则定义</small>
        </article>
      </section>

      <section className="ops-content-grid">
        <article className="panel-card ops-panel-stack span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">MASTER DATA CONTROL</p>
              <h4>主数据、物种能力包与规则</h4>
              <p className="table-subcopy">当前页已接通 `farm / unit / species / alert_rule` 相关真实接口，是监控、预警和经营分析共用的配置源头。</p>
            </div>
            <button type="button" className="text-btn" onClick={() => void loadConfigData()} disabled={loading || busy}>
              {loading ? <LoaderCircle size={16} className="spin" /> : <RefreshCcw size={16} />}
              刷新配置
            </button>
          </div>

          <div className="ops-filter-row ops-filter-row--double">
            <label className="field-block">
              <span>当前场区</span>
              <select className="ops-select" value={selectedFarmId} onChange={(event) => setSelectedFarmId(event.target.value)}>
                {farms.map((farm) => (
                  <option key={farm._id} value={farm._id}>{farm.farmName || farm._id}</option>
                ))}
              </select>
            </label>
            <div className="field-block">
              <span>当前物种</span>
              <div className="ops-chip-row">
                {speciesOptions.length ? speciesOptions.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className={`ops-chip${item.code === selectedSpeciesCode ? ' is-active' : ''}`}
                    onClick={() => setSelectedSpeciesCode(item.code)}
                  >
                    {item.label}
                  </button>
                )) : <div className="org-inline-empty">当前场区还没有启用物种，请先导入能力包。</div>}
              </div>
            </div>
          </div>

          <div className="ops-mini-grid">
            <article className="ops-list-card">
              <strong>当前场区资料</strong>
              <span>名称：{currentFarm?.farmName || '未选择场区'}</span>
              <span>区域：{currentFarm?.region || '未填写'}</span>
              <span>负责人：{currentFarm?.managerName || '未填写'}</span>
              <span>主物种覆盖：{(currentFarm?.speciesCodes || []).map((item) => resolveSpeciesLabel(item, templates)).join('、') || '未声明'}</span>
            </article>
            <article className="ops-list-card">
              <strong>当前物种配置</strong>
              <span>物种：{resolveSpeciesLabel(selectedSpeciesCode, templates)}</span>
              <span>指标：{indicators.length} 项</span>
              <span>阶段：{stages.length} 项</span>
              <span>规则：{rules.filter((item) => item.speciesCode === selectedSpeciesCode).length} 条</span>
            </article>
          </div>

          <Suspense fallback={<div className="ops-form-card"><div className="org-inline-empty">正在加载物种能力动作...</div></div>}>
            <ConfigSpeciesActionsPanel
              bootstrapSpeciesCode={bootstrapSpeciesCode}
              busy={busy}
              canManage={canManage}
              farms={farms}
              handleBootstrapSpecies={handleBootstrapSpecies}
              handleToggleSpeciesConfig={handleToggleSpeciesConfig}
              resolveSpeciesLabel={resolveSpeciesLabel}
              saving={saving}
              selectedFarmId={selectedFarmId}
              setBootstrapSpeciesCode={setBootstrapSpeciesCode}
              speciesConfigs={speciesConfigs}
              templates={templates}
            />
          </Suspense>

          <div className="ops-card-list ops-card-list--triple">
            <div className="ops-form-card">
              <strong>当前场区的单元</strong>
              {units.length ? units.map((item) => (
                <button key={item._id} type="button" className="ops-list-card ops-list-card--clickable" onClick={() => loadUnitIntoDraft(item)}>
                  <strong>{item.unitName || item.unitCode || item._id}</strong>
                  <span>{resolveSpeciesLabel(item.speciesCode, templates)} · {item.stageCode || '未分阶段'}</span>
                  <span>{item.status || 'ACTIVE'} · 数量 {Number(item.quantity || 0).toLocaleString('zh-CN')}</span>
                </button>
              )) : <div className="org-inline-empty">当前场区还没有养殖单元。</div>}
            </div>

            <div className="ops-form-card">
              <strong>指标定义</strong>
              {indicators.length ? indicators.map((item) => (
                <button key={item._id || item.indicatorCode} type="button" className="ops-list-card ops-list-card--clickable" onClick={() => loadIndicatorIntoDraft(item)}>
                  <strong>{item.indicatorName}</strong>
                  <span>{item.indicatorCode} · {item.groupCode || 'environment'}</span>
                  <span>{item.unit || '无单位'} · {item.enabled === false ? '已停用' : '启用中'}</span>
                </button>
              )) : <div className="org-inline-empty">当前物种还没有指标定义。</div>}
            </div>

            <div className="ops-form-card">
              <strong>阶段与规则</strong>
              {stages.length ? stages.map((item) => (
                <button key={item._id || item.stageCode} type="button" className="ops-list-card ops-list-card--clickable" onClick={() => loadStageIntoDraft(item)}>
                  <strong>{item.stageName}</strong>
                  <span>{item.stageCode} · 排序 {item.sortOrder}</span>
                </button>
              )) : <div className="org-inline-empty">当前物种还没有阶段定义。</div>}
              {rules.length ? rules.filter((item) => item.speciesCode === selectedSpeciesCode).slice(0, 6).map((item) => (
                <button key={item._id || item.ruleCode} type="button" className="ops-list-card ops-list-card--clickable" onClick={() => loadRuleIntoDraft(item)}>
                  <strong>{item.ruleName}</strong>
                  <span>{item.ruleCode} · {item.condition?.indicatorCode || '未绑定指标'} {item.condition?.operator || ''} {item.condition?.thresholdValue ?? ''}</span>
                  <span>{item.severity || 'MEDIUM'} · {item.enabled === false ? '已停用' : '启用中'}</span>
                </button>
              )) : <div className="org-inline-empty">当前物种还没有预警规则。</div>}
            </div>
          </div>
        </article>

        <Suspense fallback={<aside className="panel-card ops-panel-stack"><div className="org-inline-empty">正在加载配置写入面板...</div></aside>}>
          <ConfigWritePanel
            busy={busy}
            canManage={canManage}
            clearUnitDraft={clearUnitDraft}
            farmDraft={farmDraft}
            groupOptions={GROUP_OPTIONS}
            handleCreateFarm={handleCreateFarm}
            handleSaveIndicator={handleSaveIndicator}
            handleSaveRule={handleSaveRule}
            handleSaveStage={handleSaveStage}
            handleSaveUnit={handleSaveUnit}
            handleUpdateFarm={handleUpdateFarm}
            indicatorDraft={indicatorDraft}
            indicators={indicators}
            newFarmDraft={newFarmDraft}
            operatorOptions={OPERATOR_OPTIONS}
            ruleDraft={ruleDraft}
            saving={saving}
            selectedFarmId={selectedFarmId}
            severityOptions={SEVERITY_OPTIONS}
            setFarmDraft={setFarmDraft}
            setIndicatorDraft={setIndicatorDraft}
            setNewFarmDraft={setNewFarmDraft}
            setRuleDraft={setRuleDraft}
            setStageDraft={setStageDraft}
            setUnitDraft={setUnitDraft}
            speciesOptions={speciesOptions}
            stageDraft={stageDraft}
            unitDraft={unitDraft}
            unitHealthOptions={UNIT_HEALTH_OPTIONS}
            unitStatusOptions={UNIT_STATUS_OPTIONS}
          />
        </Suspense>
      </section>
    </div>
  );
}
