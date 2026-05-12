import { ClipboardList, Siren, TrendingUp } from 'lucide-react';

export default function DashboardRightAside({
  currentRole = 'TECHNICIAN',
  dashboardData = null,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatPercent,
  roleLabel,
  severityLabel,
}) {
  if (dashboardData?.mode === 'tenant') {
    return (
      <aside className="panel-card ops-panel-stack">
        <div className="panel-header compact">
          <div>
            <p className="panel-label">TENANT RANKING</p>
            <h4>场区利润与风险排序</h4>
          </div>
          <TrendingUp size={18} strokeWidth={1.8} />
        </div>
        <div className="ops-form-card">
          {(dashboardData?.payload?.farmRanking || []).slice(0, 6).map((item) => (
            <div key={item.farmId} className="ops-list-card">
              <strong>{item.farmName}</strong>
              <span>利润：{formatCurrency(item.latestProfit)}</span>
              <span>开放预警：{item.openAlertCount}（高风险 {item.highAlertCount}）</span>
              <span>最近快照：{formatDate(item.latestSnapshotDate)}</span>
            </div>
          ))}
        </div>
        <div className="ops-form-card">
          <strong>场长执行表现</strong>
          {(dashboardData?.payload?.managerPerformance || []).slice(0, 5).map((item) => (
            <div key={item.memberId} className="ops-list-card">
              <strong>{item.displayName}</strong>
              <span>覆盖场区：{item.farmCount}</span>
              <span>任务：{item.doneCount} / {item.taskTotal}</span>
              <span>完成率：{formatPercent(item.completionRate)}</span>
            </div>
          ))}
        </div>
      </aside>
    );
  }

  if (dashboardData?.mode === 'farm') {
    return (
      <aside className="panel-card ops-panel-stack">
        <div className="panel-header compact">
          <div>
            <p className="panel-label">FARM EXECUTION</p>
            <h4>场区风险与执行</h4>
          </div>
          <Siren size={18} strokeWidth={1.8} />
        </div>
        <div className="ops-form-card">
          <strong>最新开放预警</strong>
          {(dashboardData?.payload?.latestAlerts || []).length ? (dashboardData?.payload?.latestAlerts || []).map((item) => (
            <div key={item._id} className="ops-list-card">
              <strong>{item.title || '未命名预警'}</strong>
              <span>{severityLabel(item.severity)} · {item.ownerName || '系统'}</span>
              <span>{item.message || item.suggestion || '暂无说明'}</span>
            </div>
          )) : <div className="org-inline-empty">当前没有新的开放预警。</div>}
        </div>
        <div className="ops-form-card">
          <strong>下属执行概况</strong>
          {(dashboardData?.payload?.subordinateStats || []).slice(0, 6).map((item) => (
            <div key={item.memberId} className="ops-list-card">
              <strong>{item.displayName}</strong>
              <span>{item.roleLabel} · 最近活跃 {formatDateTime(item.lastActiveAt)}</span>
              <span>录数 {item.metricCount} · 任务 {item.taskDoneCount} / {item.taskTotal}</span>
            </div>
          ))}
        </div>
      </aside>
    );
  }

  return (
    <aside className="panel-card ops-panel-stack">
      <div className="panel-header compact">
        <div>
          <p className="panel-label">ROLE SNAPSHOT</p>
          <h4>执行摘要</h4>
        </div>
        <ClipboardList size={18} strokeWidth={1.8} />
      </div>
      <div className="ops-form-card">
        <strong>角色范围</strong>
        <div className="ops-list-card">
          <span>视角：{dashboardData?.payload?.scope?.scopeLabel || roleLabel(currentRole)}</span>
          <span>可见场区：{(dashboardData?.payload?.scope?.farmIds || []).length}</span>
          <span>指标趋势：{dashboardData?.payload?.metricIndicatorCode || '未指定指标'}</span>
        </div>
      </div>
      <div className="ops-form-card">
        <strong>最近利润快照</strong>
        {dashboardData?.payload?.latestSnapshot ? (
          <div className="ops-list-card">
            <strong>{formatCurrency(dashboardData.payload.latestSnapshot.estimatedProfit)}</strong>
            <span>日期：{formatDate(dashboardData.payload.latestSnapshot.snapshotDate)}</span>
            <span>预计营收：{formatCurrency(dashboardData.payload.latestSnapshot.estimatedRevenue)}</span>
          </div>
        ) : <div className="org-inline-empty">当前还没有利润快照。</div>}
      </div>
    </aside>
  );
}
