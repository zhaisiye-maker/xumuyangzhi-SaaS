import { Activity, ClipboardPlus, LoaderCircle, MonitorDot } from 'lucide-react';

export default function MonitoringWritePanel({
  busy = false,
  draft,
  handleWriteMetricRecord,
  indicators = [],
  latestMetrics = [],
  saving = false,
  setDraft,
  sourceOptions = [],
  speciesUnits = [],
}) {
  return (
    <aside className="panel-card ops-panel-stack">
      <div className="panel-header compact">
        <div>
          <p className="panel-label">WRITE METRIC</p>
          <h4>补录一条监测值</h4>
        </div>
        <ClipboardPlus size={18} strokeWidth={1.8} />
      </div>

      <div className="ops-callout">
        <Activity size={16} />
        <p>录入成功后，系统会立即评估该物种的启用规则；命中阈值会自动更新预警和任务。</p>
      </div>

      <label className="field-block">
        <span>单元</span>
        <select className="ops-select" value={draft.unitId} onChange={(event) => setDraft((current) => ({ ...current, unitId: event.target.value }))}>
          <option value="">请选择单元</option>
          {speciesUnits.map((item) => (
            <option key={item._id} value={item._id}>{item.unitName || item.unitCode || item._id}</option>
          ))}
        </select>
      </label>

      <label className="field-block">
        <span>指标</span>
        <select className="ops-select" value={draft.indicatorCode} onChange={(event) => setDraft((current) => ({ ...current, indicatorCode: event.target.value }))}>
          <option value="">请选择指标</option>
          {indicators.map((item) => (
            <option key={item.indicatorCode} value={item.indicatorCode}>{item.indicatorName || item.indicatorCode}</option>
          ))}
        </select>
      </label>

      <div className="ops-two-column">
        <label className="field-block">
          <span>监测值</span>
          <input value={draft.value} onChange={(event) => setDraft((current) => ({ ...current, value: event.target.value }))} placeholder="例如：39.6" />
        </label>
        <label className="field-block">
          <span>来源</span>
          <select className="ops-select" value={draft.source} onChange={(event) => setDraft((current) => ({ ...current, source: event.target.value }))}>
            {sourceOptions.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>
      </div>

      <label className="field-block">
        <span>备注</span>
        <input value={draft.note} onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))} placeholder="例如：晚班复测，已人工校准设备" />
      </label>

      <button type="button" className="primary-btn" onClick={handleWriteMetricRecord} disabled={saving || busy || !speciesUnits.length || !indicators.length}>
        {saving ? <LoaderCircle size={16} className="spin" /> : <MonitorDot size={16} />}
        写入监测记录
      </button>

      <div className="ops-form-card">
        <strong>最近触发链路</strong>
        {latestMetrics.slice(0, 4).length ? latestMetrics.slice(0, 4).map((item) => (
          <div key={item._id} className="ops-list-card">
            <strong>{item.unitName} · {item.indicatorName}</strong>
            <span>{item.value} · {item.sourceLabel}</span>
            <span>{item.timeText}</span>
          </div>
        )) : <div className="org-inline-empty">当前还没有最近监控记录。</div>}
      </div>
    </aside>
  );
}
