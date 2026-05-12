import {
  BellRing,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

export default function PlatformGovernanceAside({
  auditBusy = false,
  auditError = '',
  handleReloadAudit,
  selectedAuditLogs = [],
  selectedAuditTenantId = '',
  selectedAuditTenantName = '未选择租户',
  selectedGovernance = null,
  selectedRiskFlags = [],
  formatAuditActor,
  formatAuditTarget,
  formatDateTime,
}) {
  return (
    <article className="panel-card bullet-panel platform-governance-panel">
      <div className="panel-header compact">
        <div>
          <p className="panel-label">GOVERNANCE FOCUS</p>
          <h4>当前租户治理摘要</h4>
        </div>
        <ShieldAlert size={18} strokeWidth={1.8} />
      </div>
      <div className="platform-summary-stack">
        <p>租户：<strong>{selectedGovernance?.tenant?.tenantName || '未选择'}</strong></p>
        <p>权限风险：<strong>{selectedRiskFlags.length ? `${selectedRiskFlags.length} 项` : '健康'}</strong></p>
        <p>最近权限变更：<strong>{selectedGovernance?.latestAudit?.summary || '暂无记录'}</strong></p>
        <p className="platform-governance-note">{selectedGovernance?.latestAudit?.createdAt ? `${formatDateTime(selectedGovernance.latestAudit.createdAt)} · ${formatAuditActor(selectedGovernance.latestAudit)}` : '当前租户还没有权限操作审计。'}</p>
      </div>
      <div className="platform-risk-list">
        {selectedRiskFlags.length ? selectedRiskFlags.map((flag) => (
          <span key={flag.code} className={`risk-pill risk-pill--${flag.tone || 'muted'}`}>{flag.label}</span>
        )) : <span className="risk-pill risk-pill--safe"><ShieldCheck size={14} /> 没有待处理风险</span>}
      </div>
      <div className="org-callout muted">
        <BellRing size={16} />
        <p>建议优先处理“无 OWNER”“非 OWNER 未裁剪范围”这两类风险，再下钻到 `组织权限` 页执行修复。</p>
      </div>
      <div className="platform-audit-toolbar">
        <div>
          <p className="panel-label">AUDIT DRILL DOWN</p>
          <h4>{selectedAuditTenantName} 最近权限变更</h4>
        </div>
        <button
          type="button"
          className="text-btn"
          disabled={!selectedAuditTenantId || auditBusy}
          onClick={handleReloadAudit}
        >
          {auditBusy ? '正在刷新...' : '刷新明细'}
        </button>
      </div>
      {auditError ? <div className="org-inline-empty">{auditError}</div> : null}
      {!auditError && auditBusy ? <div className="org-inline-empty">正在读取当前租户最近权限审计...</div> : null}
      {!auditError && !auditBusy ? (
        selectedAuditLogs.length ? (
          <div className="org-audit-list platform-audit-list">
            {selectedAuditLogs.map((item) => (
              <div key={item._id}>
                <strong>{item.summary || item.action || '未命名操作'}</strong>
                <span className="platform-audit-meta">{formatAuditActor(item)} · {formatDateTime(item.createdAt)}</span>
                <span className="platform-audit-detail">目标成员：{formatAuditTarget(item)}</span>
              </div>
            ))}
          </div>
        ) : <div className="org-inline-empty">当前租户还没有可展示的权限审计记录。</div>
      ) : null}
    </article>
  );
}
