import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  LoaderCircle,
  RefreshCcw,
  Siren,
} from 'lucide-react';
import {
  getMonitorOverview,
  listIndicators,
  listMetricRecords,
  listTenantSpeciesConfigs,
  writeMetricRecord,
} from '../services/api';

const SOURCE_OPTIONS = [
  { value: 'manual', label: '人工录入' },
  { value: 'device', label: '设备同步' },
  { value: 'inspection', label: '巡检补录' },
];

const MonitoringWritePanel = lazy(() => import('./MonitoringWritePanel'));

function formatDateTime(value) {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString('zh-CN', {
    hour12: false,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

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


function resolveSourceLabel(source = '') {
  return SOURCE_OPTIONS.find((item) => item.value === source)?.label || source || '未标注来源';
}

function createDraft() {
  return {
    unitId: '',
    indicatorCode: '',
    value: '',
    source: 'manual',
    note: '',
  };
}

function getHealthTone(status = '') {
  if (status === 'CRITICAL') {
    return 'danger';
  }
  if (status === 'ATTENTION') {
    return 'warn';
  }
  return 'muted';
}

function decorateMetricRecord(item = {}, unitMap = {}, indicatorMap = {}, templates = []) {
  const unit = unitMap[item.unitId] || {};
  const indicator = indicatorMap[item.indicatorCode] || {};
  return {
    ...item,
    farmId: item.farmId || unit.farmId || '',
    unitName: unit.unitName || unit.unitCode || item.unitId || '未绑定单元',
    stageCode: item.stageCode || unit.stageCode || '未分阶段',
    healthStatus: unit.healthStatus || 'NORMAL',
    indicatorName: indicator.indicatorName || item.indicatorCode || '未命名指标',
    speciesLabel: resolveSpeciesLabel(item.speciesCode || unit.speciesCode, templates),
    sourceLabel: resolveSourceLabel(item.source),
    timeText: formatDateTime(item.ts || item.createdAt),
  };
}

export default function MonitoringPage({ session, workspace, templates = [], busy = false, onRefresh }) {
  const tenantId = session?.currentTenantId || '';
  const platformMode = !!session?.platformAccess?.enabled;
  const farms = workspace?.farms || [];
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [speciesConfigs, setSpeciesConfigs] = useState([]);
  const [speciesOptions, setSpeciesOptions] = useState([]);
  const [activeSpeciesCode, setActiveSpeciesCode] = useState('');
  const [overview, setOverview] = useState({ summary: { activeUnitCount: 0, quantityTotal: 0, openAlertCount: 0 }, units: [], latestMetrics: [] });
  const [records, setRecords] = useState([]);
  const [indicators, setIndicators] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [draft, setDraft] = useState(() => createDraft());

  const farmMap = useMemo(() => farms.reduce((result, item) => {
    result[item._id] = item;
    return result;
  }, {}), [farms]);
  const unitMap = useMemo(() => (overview.units || []).reduce((result, item) => {
    result[item._id] = item;
    return result;
  }, {}), [overview.units]);
  const indicatorMap = useMemo(() => indicators.reduce((result, item) => {
    result[item.indicatorCode] = item;
    return result;
  }, {}), [indicators]);

  const speciesUnits = useMemo(() => (overview.units || []).filter((item) => {
    if (!activeSpeciesCode) {
      return true;
    }
    return item.speciesCode === activeSpeciesCode;
  }), [overview.units, activeSpeciesCode]);
  const activeSpeciesLabel = useMemo(
    () => resolveSpeciesLabel(activeSpeciesCode, templates),
    [activeSpeciesCode, templates],
  );

  useEffect(() => {
    if (!selectedFarmId && farms[0]?._id) {
      setSelectedFarmId(farms[0]._id);
    }
  }, [farms, selectedFarmId]);

  useEffect(() => {
    setDraft((current) => {
      const fallbackUnitId = speciesUnits.some((item) => item._id === current.unitId)
        ? current.unitId
        : (speciesUnits[0]?._id || '');
      const fallbackIndicatorCode = indicators.some((item) => item.indicatorCode === current.indicatorCode)
        ? current.indicatorCode
        : (indicators[0]?.indicatorCode || '');
      if (fallbackUnitId === current.unitId && fallbackIndicatorCode === current.indicatorCode) {
        return current;
      }
      return {
        ...current,
        unitId: fallbackUnitId,
        indicatorCode: fallbackIndicatorCode,
      };
    });
  }, [speciesUnits, indicators]);

  async function loadMonitoringData() {
    if (!tenantId || !selectedFarmId) {
      setOverview({ summary: { activeUnitCount: 0, quantityTotal: 0, openAlertCount: 0 }, units: [], latestMetrics: [] });
      setIndicators([]);
      setRecords([]);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const configsResult = await listTenantSpeciesConfigs(tenantId);
      const nextConfigs = configsResult.items || [];
      const nextSpeciesOptions = buildSpeciesOptions(nextConfigs, templates, selectedFarmId, activeSpeciesCode);
      const nextSpeciesCode = nextSpeciesOptions.find((item) => item.code === activeSpeciesCode)?.code || nextSpeciesOptions[0]?.code || '';
      const [overviewResult, indicatorsResult, recordsResult] = await Promise.all([
        getMonitorOverview({ tenantId, farmId: selectedFarmId }),
        listIndicators({ tenantId, speciesCode: nextSpeciesCode, limit: 100 }),
        listMetricRecords({ tenantId, farmId: selectedFarmId, speciesCode: nextSpeciesCode || undefined, limit: 50 }),
      ]);

      const nextIndicators = indicatorsResult.items || [];
      const nextUnits = overviewResult.units || [];
      const nextUnitMap = nextUnits.reduce((result, item) => {
        result[item._id] = item;
        return result;
      }, {});
      const nextIndicatorMap = nextIndicators.reduce((result, item) => {
        result[item.indicatorCode] = item;
        return result;
      }, {});

      setSpeciesConfigs(nextConfigs);
      setSpeciesOptions(nextSpeciesOptions);
      setActiveSpeciesCode(nextSpeciesCode);
      setIndicators(nextIndicators);
      setOverview({
        summary: overviewResult.summary || { activeUnitCount: 0, quantityTotal: 0, openAlertCount: 0 },
        units: nextUnits,
        latestMetrics: (overviewResult.latestMetrics || []).map((item) => decorateMetricRecord(item, nextUnitMap, nextIndicatorMap, templates)),
      });
      setRecords((recordsResult.items || []).map((item) => decorateMetricRecord(item, nextUnitMap, nextIndicatorMap, templates)));
    } catch (nextError) {
      setError(nextError.message || '监控中心读取失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMonitoringData();
  }, [tenantId, selectedFarmId, activeSpeciesCode, templates]);

  async function refreshAfterMutation(message) {
    await Promise.allSettled([
      loadMonitoringData(),
      typeof onRefresh === 'function' ? onRefresh() : Promise.resolve(),
    ]);
    setSuccess(message);
  }

  async function handleWriteMetricRecord() {
    if (!tenantId || !selectedFarmId || !draft.unitId || !draft.indicatorCode || draft.value === '') {
      setError('请先选择单元、指标并填写监测值');
      return;
    }

    const unit = unitMap[draft.unitId] || {};
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const result = await writeMetricRecord({
        tenantId,
        farmId: selectedFarmId,
        unitId: draft.unitId,
        speciesCode: unit.speciesCode || activeSpeciesCode,
        stageCode: unit.stageCode || '',
        indicatorCode: draft.indicatorCode,
        value: Number(draft.value),
        source: draft.source,
        note: draft.note,
      });
      const triggeredCount = (result.triggeredAlerts || []).length;
      setDraft((current) => ({ ...current, value: '', note: '' }));
      await refreshAfterMutation(triggeredCount
        ? `监测记录已入库，并命中 ${triggeredCount} 条预警规则。`
        : '监测记录已入库，当前未触发新的预警。');
    } catch (nextError) {
      setError(nextError.message || '监测记录写入失败');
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
            <h4>当前正在查看租户监控链路</h4>
            <p>这里录入的监测值会直接触发预警规则评估，并把结果同步给预警中心和工作台。</p>
          </div>
        </section>
      ) : null}

      {error ? (
        <section className="toast-error panel-card">
          <strong>监控操作提示</strong>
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
          <span>活跃单元</span>
          <strong>{overview.summary.activeUnitCount || 0}</strong>
          <small>当前场区可参与监测的单元</small>
        </article>
        <article className="metric-card">
          <span>存栏规模</span>
          <strong>{Number(overview.summary.quantityTotal || 0).toLocaleString('zh-CN')}</strong>
          <small>按 ACTIVE 单元数量汇总</small>
        </article>
        <article className="metric-card">
          <span>开放预警</span>
          <strong>{overview.summary.openAlertCount || 0}</strong>
          <small>录数后会实时联动预警状态</small>
        </article>
        <article className="metric-card">
          <span>最近记录</span>
          <strong>{records.length}</strong>
          <small>当前筛选物种下最近 50 条</small>
        </article>
      </section>

      <section className="ops-content-grid">
        <article className="panel-card ops-panel-stack span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">MONITOR DESK</p>
              <h4>监测总览与实时录数</h4>
              <p className="table-subcopy">当前页已接通 `getMonitorOverview / listMetricRecords / writeMetricRecord`，可直接形成“录数 → 规则评估 → 预警联动”的真实闭环。</p>
            </div>
            <button type="button" className="text-btn" onClick={() => void loadMonitoringData()} disabled={loading || busy}>
              {loading ? <LoaderCircle size={16} className="spin" /> : <RefreshCcw size={16} />}
              刷新监控
            </button>
          </div>

          <div className="ops-filter-row ops-filter-row--triple">
            <label className="field-block">
              <span>场区</span>
              <select className="ops-select" value={selectedFarmId} onChange={(event) => setSelectedFarmId(event.target.value)}>
                {farms.map((farm) => (
                  <option key={farm._id} value={farm._id}>{farm.farmName || farm._id}</option>
                ))}
              </select>
            </label>
            <div className="field-block">
              <span>物种</span>
              <div className="ops-chip-row">
                {speciesOptions.length ? speciesOptions.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className={`ops-chip${item.code === activeSpeciesCode ? ' is-active' : ''}`}
                    onClick={() => setActiveSpeciesCode(item.code)}
                  >
                    {item.label}
                  </button>
                )) : <div className="org-inline-empty">当前场区还没有启用物种，请先到配置中心导入能力包。</div>}
              </div>
            </div>
            <div className="ops-callout muted">
              <Siren size={16} />
              <p>同一条记录若命中规则，后端会自动创建或刷新预警，并给任务中心同步待办。</p>
            </div>
          </div>

          <div className="ops-mini-grid">
            <article className="ops-list-card">
              <strong>当前监控上下文</strong>
              <span>场区：{farmMap[selectedFarmId]?.farmName || selectedFarmId || '未选择'}</span>
              <span>物种：{activeSpeciesLabel}</span>
              <span>启用物种：{speciesConfigs.filter((item) => item.enabled !== false).length}</span>
              <span>可录指标：{indicators.length}</span>
            </article>
            <article className="ops-list-card">
              <strong>最近链路状态</strong>
              <span>开放预警：{overview.summary.openAlertCount || 0}</span>
              <span>最近录数：{overview.latestMetrics[0]?.timeText || '暂无记录'}</span>
              <span>最近单元：{overview.latestMetrics[0]?.unitName || '暂无记录'}</span>
              <span>最近指标：{overview.latestMetrics[0]?.indicatorName || '暂无记录'}</span>
            </article>
          </div>

          <div className="ops-card-list ops-card-list--triple">
            {(speciesUnits.length ? speciesUnits : (overview.units || [])).slice(0, 6).map((item) => (
              <div key={item._id} className="ops-list-card">
                <strong>{item.unitName || item.unitCode || item._id}</strong>
                <span>{resolveSpeciesLabel(item.speciesCode, templates)} · {item.stageCode || '未分阶段'}</span>
                <span>数量 {Number(item.quantity || 0).toLocaleString('zh-CN')} / 容量 {Number(item.capacity || 0).toLocaleString('zh-CN')}</span>
                <span className={`ops-badge ops-badge--${getHealthTone(item.healthStatus)}`}>{item.healthStatus || 'NORMAL'}</span>
              </div>
            ))}
            {!overview.units.length ? <div className="org-inline-empty">当前场区还没有可监控的养殖单元，请先到配置中心补齐单元资料。</div> : null}
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>场区 / 单元</th>
                  <th>指标</th>
                  <th>值</th>
                  <th>来源</th>
                  <th>阶段 / 健康</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="6" className="org-table-empty">正在读取监测记录...</td>
                  </tr>
                ) : records.length ? records.map((item) => (
                  <tr key={item._id}>
                    <td>{item.timeText}</td>
                    <td>{farmMap[item.farmId]?.farmName || item.farmId || '未绑定场区'} / {item.unitName}</td>
                    <td>{item.speciesLabel} · {item.indicatorName}</td>
                    <td>{item.value}</td>
                    <td>{item.sourceLabel}</td>
                    <td>{item.stageCode} / {item.healthStatus}</td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="6" className="org-table-empty">当前物种还没有监测记录，可以直接在右侧补录。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <Suspense fallback={<aside className="panel-card ops-panel-stack"><div className="org-inline-empty">正在加载监测写入面板...</div></aside>}>
          <MonitoringWritePanel
            busy={busy}
            draft={draft}
            handleWriteMetricRecord={handleWriteMetricRecord}
            indicators={indicators}
            latestMetrics={overview.latestMetrics || []}
            saving={saving}
            setDraft={setDraft}
            sourceOptions={SOURCE_OPTIONS}
            speciesUnits={speciesUnits}
          />
        </Suspense>
      </section>
    </div>
  );
}
