import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Gauge,
  LoaderCircle,
  RefreshCcw,
  UsersRound,
} from 'lucide-react';
import {
  getFarmReport,
  getRoleDashboard,
  getTenantReport,
  listSubordinateTasks,
} from '../services/api';

const DashboardRightAside = lazy(() => import('./DashboardRightAside'));


function formatCurrency(value) {
  const amount = Number(value) || 0;
  return `¥ ${amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
}

function formatPercent(value) {
  const amount = Number(value) || 0;
  return `${Math.round(amount * 100)}%`;
}

function formatDate(value) {
  if (!value) {
    return '—';
  }
  return String(value).slice(0, 10);
}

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

function roleLabel(role = '') {
  if (role === 'OWNER') {
    return '企业经营视角';
  }
  if (role === 'MANAGER') {
    return '场长执行视角';
  }
  return '技术员执行视角';
}

function severityLabel(severity = '') {
  if (severity === 'HIGH') {
    return '高风险';
  }
  if (severity === 'MEDIUM') {
    return '中风险';
  }
  if (severity === 'LOW') {
    return '低风险';
  }
  return severity || '未知';
}

function normalizeTaskRows(items = []) {
  return (items || []).map((item) => ({
    ...item,
    dueText: formatDateTime(item.dueAt || item.updatedAt || item.createdAt),
    statusLabel: item.status || 'OPEN',
  }));
}

export default function DashboardPage({ session, workspace, busy = false, onRefresh }) {
  const tenantId = session?.currentTenantId || '';
  const currentRole = session?.currentMembership?.role || 'TECHNICIAN';
  const platformMode = !!session?.platformAccess?.enabled;
  const farms = workspace?.farms || [];
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [dashboardData, setDashboardData] = useState(null);
  const [taskRows, setTaskRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selectedFarmId && farms[0]?._id) {
      setSelectedFarmId(farms[0]._id);
    }
  }, [farms, selectedFarmId]);

  async function loadDashboardData() {
    if (!tenantId) {
      setDashboardData(null);
      setTaskRows([]);
      return;
    }
    if (currentRole !== 'OWNER' && !selectedFarmId) {
      return;
    }

    setLoading(true);
    setError('');
    try {
      if (currentRole === 'OWNER') {
        const result = await getTenantReport({ tenantId });
        setDashboardData({ mode: 'tenant', payload: result });
        setTaskRows(normalizeTaskRows(workspace?.tasks || []));
        return;
      }

      if (currentRole === 'MANAGER') {
        const [reportResult, taskResult] = await Promise.all([
          getFarmReport({ tenantId, farmId: selectedFarmId }),
          listSubordinateTasks({ tenantId, farmId: selectedFarmId, limit: 20 }),
        ]);
        setDashboardData({ mode: 'farm', payload: reportResult });
        setTaskRows(normalizeTaskRows(taskResult.items || []));
        return;
      }

      const result = await getRoleDashboard({ tenantId, farmId: selectedFarmId });
      setDashboardData({ mode: 'role', payload: result });
      setTaskRows(normalizeTaskRows(workspace?.tasks || []));
    } catch (nextError) {
      setError(nextError.message || '工作台读取失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboardData();
  }, [tenantId, currentRole, selectedFarmId, workspace?.tasks]);

  const metricCards = useMemo(() => {
    const payload = dashboardData?.payload || {};
    if (dashboardData?.mode === 'tenant') {
      return [
        { label: '场区数量', value: String(payload.summary?.farmCount || 0), delta: '当前租户已接入场区' },
        { label: '成员数量', value: String(payload.summary?.memberCount || 0), delta: '活跃成员总数' },
        { label: '开放预警', value: String(payload.summary?.openAlertCount || 0), delta: '跨场区风险积压' },
        { label: '利润合计', value: formatCurrency(payload.summary?.profitTotal), delta: '按各场区最新快照汇总' },
      ];
    }
    if (dashboardData?.mode === 'farm') {
      return [
        { label: '单元数量', value: String(payload.summary?.unitCount || 0), delta: '当前场区 ACTIVE 单元' },
        { label: '存栏规模', value: Number(payload.summary?.quantityTotal || 0).toLocaleString('zh-CN'), delta: '按单元数量求和' },
        { label: '开放预警', value: String(payload.summary?.openAlertCount || 0), delta: `高风险 ${payload.summary?.highAlertCount || 0} 条` },
        { label: '最新利润', value: formatCurrency(payload.summary?.latestProfit), delta: `任务完成率 ${formatPercent(payload.taskSummary?.completionRate)}` },
      ];
    }
    return [
      { label: '可见场区', value: String(payload.summary?.farmCount || 0), delta: payload.scope?.scopeLabel || roleLabel(currentRole) },
      { label: '在养单元', value: String(payload.summary?.unitCount || 0), delta: '当前权限范围内单元' },
      { label: '开放预警', value: String(payload.summary?.openAlertCount || 0), delta: `超期任务 ${payload.summary?.overdueTaskCount || 0} 条` },
      { label: '利润估算', value: formatCurrency(payload.summary?.profitEstimate), delta: `任务完成率 ${formatPercent(payload.summary?.taskCompletionRate)}` },
    ];
  }, [dashboardData, currentRole]);

  const trendCards = useMemo(() => {
    const payload = dashboardData?.payload || {};
    if (dashboardData?.mode === 'tenant') {
      return (payload.profitTrend || []).slice(-7);
    }
    if (dashboardData?.mode === 'farm') {
      return (payload.metricTrend || []).slice(-7);
    }
    return (payload.charts?.metricTrend || []).slice(-7);
  }, [dashboardData]);

  return (
    <div className="page-wrap">
      {platformMode ? (
        <section className="drill-banner panel-card">
          <div>
            <p className="panel-label">DRILL-DOWN MODE</p>
            <h4>当前正在以平台账号下钻租户工作台</h4>
            <p>这里展示的统计来自真实 reporting 视图，便于你从平台总台切到单租户后继续处理经营和执行链路。</p>
          </div>
        </section>
      ) : null}

      {error ? (
        <section className="toast-error panel-card">
          <strong>工作台提示</strong>
          <p>{error}</p>
        </section>
      ) : null}

      <section className="metric-grid">
        {metricCards.map((item) => (
          <article key={item.label} className="metric-card">
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <small>{item.delta}</small>
          </article>
        ))}
      </section>

      <section className="ops-content-grid">
        <article className="panel-card ops-panel-stack span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">REAL DASHBOARD</p>
              <h4>真实角色工作台</h4>
              <p className="table-subcopy">当前页已接通 reporting 视图，会根据当前成员角色自动切换为企业、场区或技术执行视角。</p>
            </div>
            <button type="button" className="text-btn" onClick={() => { void Promise.allSettled([loadDashboardData(), typeof onRefresh === 'function' ? onRefresh() : Promise.resolve()]); }} disabled={loading || busy}>
              {loading ? <LoaderCircle size={16} className="spin" /> : <RefreshCcw size={16} />}
              刷新工作台
            </button>
          </div>

          <div className="ops-filter-row ops-filter-row--double">
            <div className="ops-callout muted">
              <Gauge size={16} />
              <p>当前角色：{roleLabel(currentRole)}。入口页会按角色自动挑选 `tenant / farm / role dashboard`，不再继续展示通用 mock 摘要。</p>
            </div>
            {currentRole !== 'OWNER' ? (
              <label className="field-block">
                <span>当前场区</span>
                <select className="ops-select" value={selectedFarmId} onChange={(event) => setSelectedFarmId(event.target.value)}>
                  {farms.map((farm) => (
                    <option key={farm._id} value={farm._id}>{farm.farmName || farm._id}</option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="ops-callout muted">
                <UsersRound size={16} />
                <p>OWNER 默认查看跨场区企业总览，不再固定到某一个场区。</p>
              </div>
            )}
          </div>

          <div className="ops-card-list ops-card-list--triple">
            {trendCards.map((item, index) => (
              <div key={`${item.label}-${index}`} className="ops-list-card">
                <strong>{item.label}</strong>
                <span>{dashboardData?.mode === 'tenant' ? formatCurrency(item.value) : `${item.value}`}</span>
              </div>
            ))}
            {!trendCards.length ? <div className="org-inline-empty">当前还没有足够的聚合数据用于展示趋势。</div> : null}
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>任务</th>
                  <th>来源 / 状态</th>
                  <th>负责人 / 场区</th>
                  <th>截止时间</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="4" className="org-table-empty">正在读取工作台任务...</td>
                  </tr>
                ) : taskRows.length ? taskRows.slice(0, 8).map((item) => (
                  <tr key={item._id || `${item.title}-${item.dueText}`}>
                    <td>{item.title || '未命名任务'}</td>
                    <td>{item.source || 'MANUAL'} / {item.statusLabel}</td>
                    <td>{item.assigneeOpenid || item.farmId || '待分配'}</td>
                    <td>{item.dueText}</td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="4" className="org-table-empty">当前没有待办任务，说明这条链路近期比较平稳。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <Suspense fallback={<aside className="panel-card ops-panel-stack"><div className="org-inline-empty">正在加载工作台摘要侧栏...</div></aside>}>
          <DashboardRightAside
            currentRole={currentRole}
            dashboardData={dashboardData}
            formatCurrency={formatCurrency}
            formatDate={formatDate}
            formatDateTime={formatDateTime}
            formatPercent={formatPercent}
            roleLabel={roleLabel}
            severityLabel={severityLabel}
          />
        </Suspense>

      </section>
    </div>
  );
}
