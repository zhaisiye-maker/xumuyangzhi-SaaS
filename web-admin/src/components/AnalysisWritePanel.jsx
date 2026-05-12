import { ChartColumnBig, Coins, LoaderCircle, ShieldCheck, TrendingUp } from 'lucide-react';

export default function AnalysisWritePanel({
  activeSpeciesCode = '',
  activeSpeciesLabel = '未选择物种',
  busy = false,
  canManage = false,
  costDraft,
  costTypeOptions = [],
  handleGenerateSnapshot,
  handleWriteCost,
  handleWritePrice,
  priceDraft,
  saving = false,
  setCostDraft,
  setPriceDraft,
  setSnapshotDraft,
  snapshotDraft,
}) {
  return (
    <aside className="panel-card ops-panel-stack">
      <div className="panel-header compact">
        <div>
          <p className="panel-label">WRITE ACTIONS</p>
          <h4>写入经营数据</h4>
        </div>
        <Coins size={18} strokeWidth={1.8} />
      </div>

      {!canManage ? (
        <div className="ops-callout muted">
          <ShieldCheck size={16} />
          <p>当前账号只有查看权限。只有 `OWNER / MANAGER` 才能录成本、录行情或生成利润快照。</p>
        </div>
      ) : null}

      <div className="ops-form-card">
        <strong>录入成本台账</strong>
        <div className="ops-two-column">
          <label className="field-block">
            <span>成本类型</span>
            <select className="ops-select" value={costDraft.costType} onChange={(event) => setCostDraft((current) => ({ ...current, costType: event.target.value }))}>
              {costTypeOptions.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="field-block">
            <span>发生日期</span>
            <input value={costDraft.bizDate} onChange={(event) => setCostDraft((current) => ({ ...current, bizDate: event.target.value }))} />
          </label>
        </div>
        <label className="field-block">
          <span>金额</span>
          <input value={costDraft.amount} onChange={(event) => setCostDraft((current) => ({ ...current, amount: event.target.value }))} placeholder="例如：18000" />
        </label>
        <label className="field-block">
          <span>备注</span>
          <input value={costDraft.note} onChange={(event) => setCostDraft((current) => ({ ...current, note: event.target.value }))} placeholder="例如：今日饲料采购" />
        </label>
        <button type="button" className="primary-btn" onClick={handleWriteCost} disabled={saving || busy || !activeSpeciesCode}>
          {saving ? <LoaderCircle size={16} className="spin" /> : <ShieldCheck size={16} />}
          保存成本
        </button>
      </div>

      <div className="ops-form-card">
        <strong>录入租户行情</strong>
        <div className="ops-two-column">
          <label className="field-block">
            <span>行情日期</span>
            <input value={priceDraft.priceDate} onChange={(event) => setPriceDraft((current) => ({ ...current, priceDate: event.target.value }))} />
          </label>
          <label className="field-block">
            <span>销售单价</span>
            <input value={priceDraft.price} onChange={(event) => setPriceDraft((current) => ({ ...current, price: event.target.value }))} placeholder="例如：18.2" />
          </label>
        </div>
        <label className="field-block">
          <span>产品名称</span>
          <input value={priceDraft.productName} onChange={(event) => setPriceDraft((current) => ({ ...current, productName: event.target.value }))} placeholder="例如：商品猪出栏价" />
        </label>
        <label className="field-block">
          <span>备注</span>
          <input value={priceDraft.note} onChange={(event) => setPriceDraft((current) => ({ ...current, note: event.target.value }))} placeholder="例如：本地市场调研" />
        </label>
        <button type="button" className="secondary-btn" onClick={handleWritePrice} disabled={saving || busy || !activeSpeciesCode}>
          {saving ? <LoaderCircle size={16} className="spin" /> : <ChartColumnBig size={16} />}
          保存行情
        </button>
      </div>

      <div className="ops-form-card">
        <strong>生成利润快照</strong>
        <div className="ops-two-column">
          <label className="field-block">
            <span>快照日期</span>
            <input value={snapshotDraft.snapshotDate} onChange={(event) => setSnapshotDraft((current) => ({ ...current, snapshotDate: event.target.value }))} />
          </label>
          <label className="field-block">
            <span>当前物种</span>
            <input value={activeSpeciesLabel} disabled />
          </label>
        </div>
        <label className="field-block">
          <span>备注</span>
          <input value={snapshotDraft.note} onChange={(event) => setSnapshotDraft((current) => ({ ...current, note: event.target.value }))} placeholder="不填则自动带出系统生成说明" />
        </label>
        <button type="button" className="primary-btn" onClick={handleGenerateSnapshot} disabled={saving || busy || !activeSpeciesCode}>
          {saving ? <LoaderCircle size={16} className="spin" /> : <TrendingUp size={16} />}
          生成利润快照
        </button>
      </div>
    </aside>
  );
}
