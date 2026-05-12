import { BellRing, CircleAlert, LoaderCircle, ShieldAlert } from 'lucide-react';

export default function AlertsManualCreatePanel({
  busy = false,
  createSeverityOptions = [],
  draft,
  draftUnitOptions = [],
  farms = [],
  handleCreateAlert,
  notifyRoleOptions = [],
  submitting = false,
  toggleNotifyRole,
  updateDraft,
}) {
  const hasSelectedNotifyRoles = Array.isArray(draft.notifyRoles) && draft.notifyRoles.length > 0;

  return (
    <aside className="panel-card ops-panel-stack">
      <div className="panel-header compact">
        <div>
          <p className="panel-label">MANUAL ALERT</p>
          <h4>人工补录一条预警</h4>
        </div>
        <CircleAlert size={18} strokeWidth={1.8} />
      </div>

      <label className="field-block">
        <span>场区</span>
        <select className="ops-select" value={draft.farmId} onChange={(event) => updateDraft('farmId', event.target.value)}>
          <option value="">请选择场区</option>
          {farms.map((farm) => (
            <option key={farm._id} value={farm._id}>{farm.farmName || farm._id}</option>
          ))}
        </select>
      </label>

      <label className="field-block">
        <span>单元</span>
        <select className="ops-select" value={draft.unitId} onChange={(event) => updateDraft('unitId', event.target.value)}>
          <option value="">请选择单元</option>
          {draftUnitOptions.map((unit) => (
            <option key={unit._id} value={unit._id}>{unit.unitName || unit.unitCode || unit._id}</option>
          ))}
        </select>
      </label>

      <div className="ops-two-column">
        <label className="field-block">
          <span>预警等级</span>
          <select className="ops-select" value={draft.severity} onChange={(event) => updateDraft('severity', event.target.value)}>
            {createSeverityOptions.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>
        <div className="field-block">
          <span>通知角色</span>
          <div className="ops-chip-row">
            {notifyRoleOptions.map((item) => {
              const active = draft.notifyRoles.includes(item.value);
              return (
                <button
                  key={item.value}
                  type="button"
                  className={`ops-chip${active ? ' is-active' : ''}`}
                  onClick={() => toggleNotifyRole(item.value)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <label className="field-block">
        <span>预警标题</span>
        <input value={draft.title} onChange={(event) => updateDraft('title', event.target.value)} placeholder="例如：晚班巡检发现采食异常" />
      </label>

      <label className="field-block">
        <span>预警说明</span>
        <input value={draft.message} onChange={(event) => updateDraft('message', event.target.value)} placeholder="描述现场观察到的异常表现" />
      </label>

      <label className="field-block">
        <span>处置建议</span>
        <input value={draft.suggestion} onChange={(event) => updateDraft('suggestion', event.target.value)} placeholder="例如：立即复测并安排隔离观察" />
      </label>

      <div className="ops-callout">
        <BellRing size={16} />
        <p>
          {hasSelectedNotifyRoles
            ? `当前会把人工预警同步通知给 ${draft.notifyRoles.join(' / ')}，并进入与规则预警相同的任务闭环。`
            : '如果不手动指定通知角色，系统会按预警等级自动决定关联任务的责任角色。'}
        </p>
      </div>

      <div className="org-editor-actions">
        <button type="button" className="primary-btn" onClick={handleCreateAlert} disabled={submitting || busy || !draftUnitOptions.length}>
          {submitting ? <LoaderCircle size={16} className="spin" /> : <ShieldAlert size={16} />}
          创建人工预警
        </button>
      </div>
    </aside>
  );
}
