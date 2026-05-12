import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  LoaderCircle,
  RefreshCcw,
  TrendingUp,
} from 'lucide-react';
import {
  generateProfitSnapshot,
  getProfitOverview,
  listCostLedger,
  listMarketPrices,
  listTenantSpeciesConfigs,
  writeCostLedger,
  writeMarketPrice,
} from '../services/api';

const COST_TYPE_OPTIONS = [
  { value: 'feed', label: '饲料' },
  { value: 'medicine', label: '药品' },
  { value: 'labor', label: '人工' },
];

const AnalysisWritePanel = lazy(() => import('./AnalysisWritePanel'));

function formatDate(value) {
  if (!value) {
    return '—';
  }
  return String(value).slice(0, 10);
}

function formatCurrency(value) {
  const amount = Number(value) || 0;
  return `¥ ${amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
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


function resolveCostTypeLabel(costType = '') {
  return COST_TYPE_OPTIONS.find((item) => item.value === costType)?.label || costType || '其他';
}

function resolveSourceLabel(item = {}) {
  if (item.marketScope === 'SYSTEM') {
    return '系统行情兜底';
  }
  if (item.source === 'manual') {
    return '人工录入';
  }
  if (item.source === 'market') {
    return '市场同步';
  }
  return item.source || '租户行情';
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export default function AnalysisPage({ session, workspace, templates = [], busy = false, onRefresh }) {
  const tenantId = session?.currentTenantId || '';
  const platformMode = !!session?.platformAccess?.enabled;
  const currentRole = session?.currentMembership?.role || '';
  const canManage = ['OWNER', 'MANAGER'].includes(currentRole);
  const farms = workspace?.farms || [];
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [speciesConfigs, setSpeciesConfigs] = useState([]);
  const [speciesOptions, setSpeciesOptions] = useState([]);
  const [activeSpeciesCode, setActiveSpeciesCode] = useState('');
  const [latestSnapshot, setLatestSnapshot] = useState(null);
  const [snapshots, setSnapshots] = useState([]);
  const [costs, setCosts] = useState([]);
  const [prices, setPrices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [costDraft, setCostDraft] = useState({ costType: 'feed', amount: '', bizDate: today(), note: '' });
  const [priceDraft, setPriceDraft] = useState({ priceDate: today(), price: '', productName: '', note: '' });
  const [snapshotDraft, setSnapshotDraft] = useState({ snapshotDate: today(), note: '' });
  const farmMap = useMemo(() => farms.reduce((result, item) => {
    result[item._id] = item;
    return result;
  }, {}), [farms]);
  const activeSpeciesLabel = useMemo(
    () => resolveSpeciesLabel(activeSpeciesCode, templates),
    [activeSpeciesCode, templates],
  );

  useEffect(() => {
    if (!selectedFarmId && farms[0]?._id) {
      setSelectedFarmId(farms[0]._id);
    }
  }, [farms, selectedFarmId]);

  async function loadAnalysisData() {
    if (!tenantId || !selectedFarmId) {
      setLatestSnapshot(null);
      setSnapshots([]);
      setCosts([]);
      setPrices([]);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const configsResult = await listTenantSpeciesConfigs(tenantId);
      const nextConfigs = configsResult.items || [];
      const nextSpeciesOptions = buildSpeciesOptions(nextConfigs, templates, selectedFarmId, activeSpeciesCode);
      const nextSpeciesCode = nextSpeciesOptions.find((item) => item.code === activeSpeciesCode)?.code || nextSpeciesOptions[0]?.code || '';

      const [profitResult, costsResult, pricesResult] = await Promise.all([
        getProfitOverview({ tenantId, farmId: selectedFarmId, speciesCode: nextSpeciesCode, limit: 20 }),
        listCostLedger({ tenantId, farmId: selectedFarmId, speciesCode: nextSpeciesCode, limit: 30 }),
        listMarketPrices({ tenantId, speciesCode: nextSpeciesCode, limit: 30 }),
      ]);

      setSpeciesConfigs(nextConfigs);
      setSpeciesOptions(nextSpeciesOptions);
      setActiveSpeciesCode(nextSpeciesCode);
      setLatestSnapshot(
        profitResult.latest
          ? {
            ...profitResult.latest,
            speciesLabel: resolveSpeciesLabel(profitResult.latest.speciesCode, templates),
          }
          : null,
      );
      setSnapshots((profitResult.items || []).map((item) => ({
        ...item,
        speciesLabel: resolveSpeciesLabel(item.speciesCode, templates),
      })));
      setCosts((costsResult.items || []).map((item) => ({
        ...item,
        costTypeLabel: resolveCostTypeLabel(item.costType),
        speciesLabel: resolveSpeciesLabel(item.speciesCode, templates),
        farmName: farmMap[item.farmId]?.farmName || item.farmId || '未绑定场区',
      })));
      setPrices((pricesResult.items || []).map((item) => ({
        ...item,
        speciesLabel: resolveSpeciesLabel(item.speciesCode, templates),
        sourceLabel: resolveSourceLabel(item),
      })));
    } catch (nextError) {
      setError(nextError.message || '经营分析读取失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAnalysisData();
  }, [tenantId, selectedFarmId, activeSpeciesCode, templates]);

  async function refreshAfterMutation(message, withWorkspaceRefresh = false) {
    await Promise.allSettled([
      loadAnalysisData(),
      withWorkspaceRefresh && typeof onRefresh === 'function' ? onRefresh() : Promise.resolve(),
    ]);
    setSuccess(message);
  }

  async function handleWriteCost() {
    if (!canManage || !tenantId || !selectedFarmId || !activeSpeciesCode) {
      return;
    }
    if (!costDraft.amount) {
      setError('请先填写成本金额');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await writeCostLedger({
        tenantId,
        farmId: selectedFarmId,
        speciesCode: activeSpeciesCode,
        costType: costDraft.costType,
        amount: Number(costDraft.amount) || 0,
        bizDate: costDraft.bizDate,
        note: costDraft.note,
      });
      setCostDraft((current) => ({ ...current, amount: '', note: '' }));
      await refreshAfterMutation('成本台账已入库，可直接继续生成利润快照。');
    } catch (nextError) {
      setError(nextError.message || '成本保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleWritePrice() {
    if (!canManage || !tenantId || !activeSpeciesCode) {
      return;
    }
    if (!priceDraft.price) {
      setError('请先填写行情单价');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await writeMarketPrice({
        tenantId,
        speciesCode: activeSpeciesCode,
        priceDate: priceDraft.priceDate,
        price: Number(priceDraft.price) || 0,
        productName: priceDraft.productName,
        note: priceDraft.note,
        source: 'manual',
      });
      setPriceDraft((current) => ({ ...current, price: '', productName: '', note: '' }));
      await refreshAfterMutation('行情已更新，新的利润快照会自动优先读取最新租户行情。');
    } catch (nextError) {
      setError(nextError.message || '行情保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateSnapshot() {
    if (!canManage || !tenantId || !selectedFarmId || !activeSpeciesCode) {
      return;
    }
    if (!snapshotDraft.snapshotDate) {
      setError('请先填写快照日期');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await generateProfitSnapshot({
        tenantId,
        farmId: selectedFarmId,
        speciesCode: activeSpeciesCode,
        snapshotDate: snapshotDraft.snapshotDate,
        note: snapshotDraft.note,
      });
      await refreshAfterMutation('利润快照已生成，工作台总览也会同步看到最新利润。', true);
    } catch (nextError) {
      setError(nextError.message || '利润快照生成失败');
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
            <h4>当前正在查看租户经营分析链路</h4>
            <p>如果平台账号未真实加入当前租户，`cost / market / snapshot` 相关写操作仍会按租户权限规则校验。</p>
          </div>
        </section>
      ) : null}

      {error ? (
        <section className="toast-error panel-card">
          <strong>经营操作提示</strong>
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
          <span>最新利润</span>
          <strong>{formatCurrency(latestSnapshot?.estimatedProfit)}</strong>
          <small>{latestSnapshot ? `${formatDate(latestSnapshot.snapshotDate)} · ${latestSnapshot.speciesLabel}` : '尚未生成快照'}</small>
        </article>
        <article className="metric-card">
          <span>预计营收</span>
          <strong>{formatCurrency(latestSnapshot?.estimatedRevenue)}</strong>
          <small>按当前存栏与最近行情测算</small>
        </article>
        <article className="metric-card">
          <span>当日成本</span>
          <strong>{formatCurrency(latestSnapshot?.totalCost)}</strong>
          <small>快照同日成本台账汇总</small>
        </article>
        <article className="metric-card">
          <span>存栏数量</span>
          <strong>{Number(latestSnapshot?.inventoryQuantity || 0).toLocaleString('zh-CN')}</strong>
          <small>生成快照时按 ACTIVE 单元求和</small>
        </article>
      </section>

      <section className="ops-content-grid">
        <article className="panel-card ops-panel-stack span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">PROFIT DESK</p>
              <h4>真实经营分析数据</h4>
              <p className="table-subcopy">当前页已接通 `listCostLedger / listMarketPrices / getProfitOverview / generateProfitSnapshot`，可直接完成“录成本 → 录行情 → 生成利润快照”的闭环。</p>
            </div>
            <button type="button" className="text-btn" onClick={() => void loadAnalysisData()} disabled={loading || busy}>
              {loading ? <LoaderCircle size={16} className="spin" /> : <RefreshCcw size={16} />}
              刷新经营数据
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
                )) : <div className="org-inline-empty">当前租户还没有可分析的物种，请先到配置中心导入能力包。</div>}
              </div>
            </div>
            <div className="ops-callout muted">
              <TrendingUp size={16} />
              <p>若租户缺少自有行情，后端会自动回退到 `system` 行情，保证利润测算不断链。</p>
            </div>
          </div>

          <div className="ops-mini-grid">
            <article className="ops-list-card">
              <strong>最近利润快照</strong>
              {latestSnapshot ? (
                <>
                  <span>物种：{latestSnapshot.speciesLabel}</span>
                  <span>单价：{formatCurrency(latestSnapshot.pricePerUnit)}</span>
                  <span>快照日期：{formatDate(latestSnapshot.snapshotDate)}</span>
                  <span>备注：{latestSnapshot.note || '自动生成'}</span>
                </>
              ) : <span className="ops-muted">当前还没有利润快照。</span>}
            </article>
            <article className="ops-list-card">
              <strong>当前分析上下文</strong>
              <span>场区：{farmMap[selectedFarmId]?.farmName || selectedFarmId || '未选择'}</span>
              <span>物种：{activeSpeciesLabel}</span>
              <span>可写权限：{canManage ? 'MANAGER / OWNER 可写' : 'TECHNICIAN 只读'}</span>
              <span>已启用物种：{speciesConfigs.filter((item) => item.enabled !== false).length}</span>
            </article>
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>类型</th>
                  <th>日期</th>
                  <th>对象</th>
                  <th>金额 / 单价</th>
                  <th>备注</th>
                </tr>
              </thead>
              <tbody>
                {[...costs.slice(0, 6).map((item) => ({
                  kind: '成本',
                  date: formatDate(item.bizDate),
                  target: `${item.speciesLabel} · ${item.costTypeLabel}`,
                  amount: formatCurrency(item.amount),
                  note: item.note || item.farmName,
                })), ...prices.slice(0, 6).map((item) => ({
                  kind: '行情',
                  date: formatDate(item.priceDate),
                  target: `${item.speciesLabel} · ${item.productName || item.speciesLabel}`,
                  amount: formatCurrency(item.price),
                  note: item.sourceLabel,
                }))].length ? ([...costs.slice(0, 6).map((item) => ({
                  kind: '成本',
                  date: formatDate(item.bizDate),
                  target: `${item.speciesLabel} · ${item.costTypeLabel}`,
                  amount: formatCurrency(item.amount),
                  note: item.note || item.farmName,
                })), ...prices.slice(0, 6).map((item) => ({
                  kind: '行情',
                  date: formatDate(item.priceDate),
                  target: `${item.speciesLabel} · ${item.productName || item.speciesLabel}`,
                  amount: formatCurrency(item.price),
                  note: item.sourceLabel,
                }))].map((row, index) => (
                  <tr key={`${row.kind}-${row.date}-${index}`}>
                    <td>{row.kind}</td>
                    <td>{row.date}</td>
                    <td>{row.target}</td>
                    <td>{row.amount}</td>
                    <td>{row.note}</td>
                  </tr>
                ))) : (
                  <tr>
                    <td colSpan="5" className="org-table-empty">当前物种还没有成本或行情记录，可直接在右侧录入。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <Suspense fallback={<aside className="panel-card ops-panel-stack"><div className="org-inline-empty">正在加载经营写入面板...</div></aside>}>
          <AnalysisWritePanel
            activeSpeciesCode={activeSpeciesCode}
            activeSpeciesLabel={activeSpeciesLabel}
            busy={busy}
            canManage={canManage}
            costDraft={costDraft}
            costTypeOptions={COST_TYPE_OPTIONS}
            handleGenerateSnapshot={handleGenerateSnapshot}
            handleWriteCost={handleWriteCost}
            handleWritePrice={handleWritePrice}
            priceDraft={priceDraft}
            saving={saving}
            setCostDraft={setCostDraft}
            setPriceDraft={setPriceDraft}
            setSnapshotDraft={setSnapshotDraft}
            snapshotDraft={snapshotDraft}
          />
        </Suspense>
      </section>
    </div>
  );
}
