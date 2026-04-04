import { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Building2,
  ClipboardList,
  Crown,
  Factory,
  LoaderCircle,
  UsersRound,
} from 'lucide-react';
import { getPlatformOverview } from '../services/api';

function formatCurrency(value) {
  const amount = Number(value) || 0;
  return `¥ ${amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
}

function buildMetricCards(overview = {}) {
  return [
    { label: '租户总数', value: String(overview.totalTenants || 0), delta: '已接入平台总览' },
    { label: '活跃场区', value: String(overview.totalFarms || 0), delta: '跨租户汇总' },
    { label: '活跃成员', value: String(overview.totalMembers || 0), delta: '租户组织规模' },
    { label: '开放预警', value: String(overview.totalOpenAlerts || 0), delta: '需平台跟踪' },
    { label: '待办任务', value: String(overview.totalOpenTasks || 0), delta: '跨租户执行面' },
  ];
}

function getTenantScore(item = {}) {
  const stats = item.stats || {};
  return ((Number(stats.openAlertCount) || 0) * 5)
    + ((Number(stats.openTaskCount) || 0) * 3)
    + (Number(stats.memberCount) || 0);
}

function matchesTenantContext(item, tenantId) {
  if (!item?.tenant || !tenantId) {
    return false;
  }
  return item.tenant._id === tenantId || item.tenant.tenantCode === tenantId;
}

export default function PlatformConsolePage({ session, switching = false, onSwitchTenant }) {

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [overview, setOverview] = useState(null);
  const [selectedTenantId, setSelectedTenantId] = useState('');

  async function loadOverview() {
    setBusy(true);
    setError('');
    try {
      const result = await getPlatformOverview();
      setOverview(result);
    } catch (nextError) {
      setError(nextError.message || '平台总览读取失败');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  const metricCards = useMemo(() => buildMetricCards(overview?.overview), [overview]);
  const operatorName = session?.platformAccess?.displayName || session?.principalId || '平台运营账号';
  const tenants = overview?.items || [];
  const currentTenantContext = session?.currentTenantId || '';

  useEffect(() => {
    setSelectedTenantId((previous) => {
      if (!tenants.length) {
        return '';
      }
      if (previous && tenants.some((item) => item.tenant?._id === previous)) {
        return previous;
      }
      const attachedTenant = tenants.find((item) => matchesTenantContext(item, currentTenantContext));
      return attachedTenant?.tenant?._id || tenants[0]?.tenant?._id || '';
    });
  }, [tenants, currentTenantContext]);

  const currentAttachedTenant = useMemo(
    () => tenants.find((item) => matchesTenantContext(item, currentTenantContext)) || null,
    [tenants, currentTenantContext],
  );

  const selectedTenant = useMemo(
    () => tenants.find((item) => item.tenant?._id === selectedTenantId) || currentAttachedTenant || tenants[0] || null,
    [tenants, selectedTenantId, currentAttachedTenant],
  );

  const prioritizedTenants = useMemo(
    () => [...tenants].sort((left, right) => getTenantScore(right) - getTenantScore(left)),
    [tenants],
  );

  const selectedTenantStats = selectedTenant?.stats || {};
  const selectedTenantOwner = selectedTenant?.owner || {};
  const canOpenDrillDown = !!selectedTenant && matchesTenantContext(selectedTenant, currentTenantContext);
  const canSwitchTenant = !!selectedTenant?.tenant?._id && typeof onSwitchTenant === 'function';

  return (

    <div className="platform-wrap">
      <section className="hero-panel platform-hero">
        <div className="hero-copy">
          <p className="eyebrow">PLATFORM OPS CONSOLE</p>
          <div className="title-row">
            <span className="hero-icon"><Crown size={24} strokeWidth={1.8} /></span>
            <h3>平台运营总台已接入 CloudBase 多租户总览</h3>
          </div>
          <p className="hero-description">
            当前以 {operatorName} 的平台身份查看所有租户的运行概况、风险积压、组织规模与最新经营快照。
          </p>
          <div className="hero-actions">
            <button type="button" className="primary-btn" onClick={() => void loadOverview()} disabled={busy}>
              {busy ? <LoaderCircle size={16} className="spin" /> : <Building2 size={16} />}
              刷新平台总览
            </button>
          </div>
        </div>

        <div className="hero-side platform-side">
          <div className="hero-side-card angle-top">
            <span>平台角色</span>
            <strong>{session?.platformAccess?.role || 'VIEWER'}</strong>
            <small>{session?.platformAccess?.scope || 'ALL'} 范围</small>
          </div>
          <div className="hero-side-card angle-bottom">
            <span>附带租户上下文</span>
            <strong>{session?.currentTenantId || '未附带'}</strong>
            <small>仅用于需要下钻租户链路时联调，默认仍是跨租户平台视角</small>
          </div>
        </div>
      </section>

      {error ? (
        <section className="toast-error panel-card">
          <strong>平台总览读取失败</strong>
          <p>{error}</p>
        </section>
      ) : null}

      <section className="platform-metric-grid">
        {metricCards.map((item) => (
          <article key={item.label} className="metric-card">
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <small>{item.delta}</small>
          </article>
        ))}
      </section>

      <section className="platform-drill-grid">
        <article className="panel-card tenant-focus-card">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">CURRENT DRILL TARGET</p>
              <h4>{selectedTenant?.tenant?.tenantName || '尚未选择租户'}</h4>
            </div>
            <Building2 size={18} strokeWidth={1.8} />
          </div>
          <p className="tenant-focus-copy">
            {selectedTenant
              ? `当前正在聚焦 ${selectedTenant.tenant.tenantName || '未命名租户'}。你可以先在总台比较风险，再决定是否进入租户下钻页。`
              : '当前暂无可聚焦的租户，请先完成租户初始化。'}
          </p>
          <div className="tenant-focus-grid">
            <div className="tenant-focus-metric">
              <span>主物种</span>
              <strong>{selectedTenant?.tenant?.primarySpeciesCode || '未配置'}</strong>
            </div>
            <div className="tenant-focus-metric">
              <span>运营负责人</span>
              <strong>{selectedTenantOwner.displayName || selectedTenantOwner.openid || '未绑定'}</strong>
            </div>
            <div className="tenant-focus-metric">
              <span>开放预警</span>
              <strong>{selectedTenantStats.openAlertCount || 0}</strong>
            </div>
            <div className="tenant-focus-metric">
              <span>待办任务</span>
              <strong>{selectedTenantStats.openTaskCount || 0}</strong>
            </div>
          </div>
          <div className="tenant-focus-actions">
            <button
              type="button"
              className="primary-btn"
              disabled={!canSwitchTenant || switching}
              onClick={() => {
                if (selectedTenant?.tenant?._id) {
                  onSwitchTenant(selectedTenant.tenant._id);
                }
              }}
            >
              {switching
                ? '正在切换租户上下文...'
                : (canOpenDrillDown ? '进入当前附带租户工作台' : '切换并进入该租户工作台')}
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={!currentAttachedTenant || switching}
              onClick={() => {
                if (currentAttachedTenant?.tenant?._id) {
                  setSelectedTenantId(currentAttachedTenant.tenant._id);
                }
              }}
            >
              {currentAttachedTenant ? '回到当前附带租户' : '当前无附带租户'}
            </button>
          </div>
          <p className="tenant-focus-note">
            {canOpenDrillDown
              ? '当前选中的就是本次会话附带租户，可直接进入下钻页继续联调。'
              : '当前选中的租户会被写入平台会话 currentTenantId，切换成功后将直接进入该租户工作台。'}
          </p>

        </article>

        <article className="panel-card tenant-switch-panel">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">TENANT SHORTLIST</p>
              <h4>优先关注租户</h4>
            </div>
            <UsersRound size={18} strokeWidth={1.8} />
          </div>
          <div className="tenant-switch-list">
            {prioritizedTenants.length ? prioritizedTenants.slice(0, 5).map((item, index) => {
              const active = item.tenant?._id === selectedTenant?.tenant?._id;
              const attached = matchesTenantContext(item, currentTenantContext);
              return (
                <button
                  key={item.tenant._id}
                  type="button"
                  className={`tenant-switch-item${active ? ' is-active' : ''}`}
                  onClick={() => setSelectedTenantId(item.tenant._id)}
                >
                  <div>
                    <strong>{item.tenant.tenantName || '未命名租户'}</strong>
                    <small>
                      {item.stats.openAlertCount || 0} 条预警 · {item.stats.openTaskCount || 0} 条待办 · {item.stats.memberCount || 0} 名成员
                    </small>
                  </div>
                  <span className={`tenant-switch-badge${attached ? ' is-attached' : ''}`}>
                    {attached ? '当前附带' : `优先级 ${index + 1}`}
                  </span>
                </button>
              );
            }) : (
              <div className="platform-empty">当前没有可展示的租户数据。</div>
            )}
          </div>
        </article>
      </section>

      <section className="content-grid platform-content-grid">
        <article className="table-panel panel-card span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">TENANT MATRIX</p>
              <h4>租户运行矩阵</h4>
            </div>
            <button type="button" className="text-btn" onClick={() => void loadOverview()} disabled={busy}>
              重新拉取
            </button>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>租户</th>
                  <th>主物种</th>
                  <th>场区</th>
                  <th>成员</th>
                  <th>开放预警</th>
                  <th>待办任务</th>
                  <th>最近利润</th>
                  <th>负责人</th>
                </tr>
              </thead>
              <tbody>
                {tenants.length ? tenants.map((item) => {
                  const selected = item.tenant._id === selectedTenant?.tenant?._id;
                  const attached = matchesTenantContext(item, currentTenantContext);
                  return (
                    <tr key={item.tenant._id} className={selected ? 'table-row-focus' : ''}>
                      <td>
                        <strong>{item.tenant.tenantName || '未命名租户'}</strong>
                        <div className="table-subcopy">{item.tenant.tenantCode || item.tenant._id}</div>
                        {attached ? <div className="table-tag">当前附带</div> : null}
                        {!attached && selected ? <div className="table-tag is-soft">观察对象</div> : null}
                      </td>
                      <td>{item.tenant.primarySpeciesCode || '未配置'}</td>
                      <td>{item.stats.farmCount || 0}</td>
                      <td>{item.stats.memberCount || 0}</td>
                      <td>{item.stats.openAlertCount || 0}</td>
                      <td>{item.stats.openTaskCount || 0}</td>
                      <td>{item.stats.latestProfit ? formatCurrency(item.stats.latestProfit.estimatedProfit) : '尚未生成'}</td>
                      <td>{item.owner?.displayName || item.owner?.openid || '未绑定'}</td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan="8">
                      <div className="platform-empty">当前没有可展示的租户数据。</div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="panel-card bullet-panel">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">PLATFORM PRIORITIES</p>
              <h4>今日运营重点</h4>
            </div>
            <BellRing size={18} strokeWidth={1.8} />
          </div>
          <ul>
            <li>优先跟进开放预警数较高的租户，避免租户侧长时间无人闭环。</li>
            <li>核查新开通租户是否已完成首场区与物种能力包初始化。</li>
            <li>按成员规模与待办任务量评估代运营投入优先级。</li>
          </ul>
        </article>

        <article className="panel-card bullet-panel">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">OPERATING MODEL</p>
              <h4>平台视角说明</h4>
            </div>
            <UsersRound size={18} strokeWidth={1.8} />
          </div>
          <ul>
            <li>平台账号通过 `user_profiles.platformRole` 获得平台级查看权限。</li>
            <li>租户后台仍保持 `OWNER / MANAGER / TECHNICIAN` 的租户内权限模型。</li>
            <li>后续可继续扩展租户详情、代运营介入、跨租户审计与套餐管理。</li>
          </ul>
        </article>
      </section>

      <section className="feature-grid platform-feature-grid">
        <article className="feature-card">
          <div className="feature-heading">
            <span className="orbital-icon"><Factory size={18} strokeWidth={1.8} /></span>
            <h4>租户开通视角</h4>
          </div>
          <p>统一查看每个租户是否已完成首场区初始化、主物种绑定和运营负责人录入。</p>
        </article>
        <article className="feature-card feature-2">
          <div className="feature-heading">
            <span className="orbital-icon"><ClipboardList size={18} strokeWidth={1.8} /></span>
            <h4>执行积压视角</h4>
          </div>
          <p>通过开放预警与待办任务数量，快速识别需要平台团队介入的租户。</p>
        </article>
        <article className="feature-card feature-3">
          <div className="feature-heading">
            <span className="orbital-icon"><UsersRound size={18} strokeWidth={1.8} /></span>
            <h4>组织规模视角</h4>
          </div>
          <p>结合成员规模和主物种，判断租户所处阶段，并安排客户成功与运营动作。</p>
        </article>
      </section>
    </div>
  );
}
