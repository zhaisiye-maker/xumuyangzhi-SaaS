export default function OrganizationFooterPanels({ auditLogs = [], formatDateTime, roleOptions = [] }) {
  return (
    <section className="footer-strip">
      <article className="panel-card bullet-panel">
        <div className="panel-header compact">
          <div>
            <p className="panel-label">ROLE CONTRACT</p>
            <h4>当前角色模型</h4>
          </div>
        </div>
        <ul>
          {roleOptions.map((item) => (
            <li key={item.value}>{item.description}</li>
          ))}
        </ul>
      </article>

      <article className="panel-card bullet-panel org-audit-panel">
        <div className="panel-header compact">
          <div>
            <p className="panel-label">AUDIT TRAIL</p>
            <h4>最近权限操作</h4>
          </div>
        </div>
        {auditLogs.length ? (
          <div className="org-audit-list">
            {auditLogs.map((item) => (
              <div key={item._id}>
                <strong>{item.summary || item.action || '未命名操作'}</strong>
                <span>
                  {(item.actor && (item.actor.displayName || item.actor.identityId || item.actor.principalId || item.actor.openid)) || '系统'} · {formatDateTime(item.createdAt)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="org-inline-empty">当前租户还没有成员权限操作记录。</div>
        )}
      </article>

      <article className="panel-card bullet-panel">
        <div className="panel-header compact">
          <div>
            <p className="panel-label">SCHEMA NOTES</p>
            <h4>这页已接通的后端对象</h4>
          </div>
        </div>
        <ul>
          <li>`tenant_memberships`：成员角色、状态、场区/单元范围。</li>
          <li>`tenant_audit_logs`：成员加入、恢复、停用与权限变更的最近记录。</li>
          <li>`user_profiles.currentTenantId`：租户切换后的当前上下文。</li>
          <li>`farms / breeding_units`：授权范围选择器的数据来源。</li>
        </ul>
      </article>
    </section>
  );
}
