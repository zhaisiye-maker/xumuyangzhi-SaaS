import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ClipboardList,
  Crown,
  Factory,
  LoaderCircle,
  ShieldAlert,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';
import { getPlatformGovernance, getPlatformOverview, getPlatformTenantAuditLogs } from '../services/api';

const PlatformGovernanceAside = lazy(() => import('./PlatformGovernanceAside'));

function formatCurrency(value) {
  const amount = Number(value) || 0;
  return `¥ ${amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
}

function formatDateTime(value) {
  if (!value) {
    return '—';
  }
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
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

function buildGovernanceMetricCards(overview = {}) {
  return [
    { label: '风险租户', value: String(overview.riskyTenantCount || 0), delta: '存在权限治理异常' },
    { label: '无 OWNER 租户', value: String(overview.ownerlessTenantCount || 0), delta: '需要立即补位' },
    { label: '停用成员', value: String(overview.inactiveMemberCount || 0), delta: '待恢复或清理' },
    { label: '未裁剪授权成员', value: String(overview.unrestrictedMemberCount || 0), delta: '非 OWNER 全量访问' },
    { label: '有审计租户', value: String(overview.auditedTenantCount || 0), delta: '已记录权限操作' },
  ];
}

function getGovernanceScore(item = {}) {
  const stats = item.stats || {};
  const riskCount = Array.isArray(item.riskFlags) ? item.riskFlags.length : 0;
  return (riskCount * 100)
    + ((Number(stats.unrestrictedMemberCount) || 0) * 10)
    + (Number(stats.inactiveMemberCount) || 0);
}

function matchesTenantContext(item, tenantId) {
  if (!item?.tenant || !tenantId) {
    return false;
  }
  return item.tenant._id === tenantId || item.tenant.tenantCode === tenantId;
}

function buildRiskSummary(flags = []) {
  if (!flags.length) {
    return '暂无明显权限风险';
  }
  return flags.map((item) => item.label).join('、');
}

function formatAuditActor(item = {}) {
  return item.actor?.displayName || item.actor?.principalId || item.actor?.openid || '系统';
}

function formatAuditTarget(item = {}) {
  const target = item.target || {};
  const labels = [target.displayName || target.identityId, target.role, target.status].filter(Boolean);
  return labels.join(' · ') || '未标注目标成员';
}

export default function PlatformConsolePage({ session, switching = false, onSwitchTenant }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [overview, setOverview] = useState(null);
  const [governance, setGovernance] = useState(null);
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [selectedAuditLogs, setSelectedAuditLogs] = useState([]);
  const [auditReloadToken, setAuditReloadToken] = useState(0);

  async function loadConsole() {
    setBusy(true);
    setError('');
    try {
      const [overviewResult, governanceResult] = await Promise.all([
        getPlatformOverview(),
        getPlatformGovernance(),
      ]);
      setOverview(overviewResult);
      setGovernance(governanceResult);
      setAuditReloadToken((value) => value + 1);
    } catch (nextError) {
      setError(nextError.message || '平台总览读取失败');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadConsole();
  }, []);

  const metricCards = useMemo(() => buildMetricCards(overview?.overview), [overview]);
  const governanceCards = useMemo(() => buildGovernanceMetricCards(governance?.overview), [governance]);
  const operatorName = session?.platformAccess?.displayName || session?.principalId || '平台运营账号';
  const tenants = overview?.items || [];
  const governanceItems = governance?.items || [];
  const currentTenantContext = session?.currentTenantId || '';

  useEffect(() => {
    setSelectedTenantId((previous) => {
      if (!tenants.length && !governanceItems.length) {
        return '';
      }
      const tenantPool = governanceItems.length ? governanceItems : tenants;
      if (previous && tenantPool.some((item) => item.tenant?._id === previous)) {
        return previous;
      }
      const attachedTenant = tenantPool.find((item) => matchesTenantContext(item, currentTenantContext));
      return attachedTenant?.tenant?._id || tenantPool[0]?.tenant?._id || '';
    });
  }, [tenants, governanceItems, currentTenantContext]);

  const currentAttachedTenant = useMemo(
    () => tenants.find((item) => matchesTenantContext(item, currentTenantContext)) || null,
    [tenants, currentTenantContext],
  );

  const selectedTenant = useMemo(
    () => tenants.find((item) => item.tenant?._id === selectedTenantId)
      || currentAttachedTenant
      || tenants[0]
      || null,
    [tenants, selectedTenantId, currentAttachedTenant],
  );

  const selectedGovernance = useMemo(
    () => governanceItems.find((item) => item.tenant?._id === selectedTenantId)
      || governanceItems.find((item) => matchesTenantContext(item, currentTenantContext))
      || governanceItems[0]
      || null,
    [governanceItems, selectedTenantId, currentTenantContext],
  );

  const prioritizedGovernanceTenants = useMemo(
    () => [...governanceItems].sort((left, right) => getGovernanceScore(right) - getGovernanceScore(left)),
    [governanceItems],
  );

  const selectedTenantSnapshot = selectedTenant?.tenant || selectedGovernance?.tenant || null;
  const selectedTenantStats = selectedTenant?.stats || {};
  const selectedTenantOwner = selectedTenant?.owner || {};
  const selectedGovernanceStats = selectedGovernance?.stats || {};
  const selectedRiskFlags = selectedGovernance?.riskFlags || [];
  const selectedAuditTenantId = selectedGovernance?.tenant?._id || selectedTenantSnapshot?._id || '';
  const selectedAuditTenantName = selectedGovernance?.tenant?.tenantName || selectedTenantSnapshot?.tenantName || '未选择租户';
  const selectedTenantIdForSwitch = selectedTenant?.tenant?._id || selectedGovernance?.tenant?._id || '';
  const canOpenDrillDown = !!selectedTenantSnapshot && matchesTenantContext({ tenant: selectedTenantSnapshot }, currentTenantContext);
  const canSwitchTenant = !!selectedTenantIdForSwitch && typeof onSwitchTenant === 'function';

  useEffect(() => {
    let cancelled = false;

    async function loadSelectedAuditTrail() {
      if (!selectedAuditTenantId) {
        setSelectedAuditLogs([]);
        setAuditError('');
        setAuditBusy(false);
        return;
      }

      setAuditBusy(true);
      setAuditError('');
      try {
        const result = await getPlatformTenantAuditLogs({ tenantId: selectedAuditTenantId, limit: 10 });
        if (!cancelled) {
          setSelectedAuditLogs(result.items || []);
        }
      } catch (nextError) {
        if (!cancelled) {
          setSelectedAuditLogs([]);
          setAuditError(nextError.message || '租户审计明细读取失败');
        }
      } finally {
        if (!cancelled) {
          setAuditBusy(false);
        }
      }
    }

    void loadSelectedAuditTrail();
    return () => {
      cancelled = true;
    };
  }, [selectedAuditTenantId, auditReloadToken]);

  return (
    <div className="platform-wrap">
      <section className="hero-panel platform-hero">
        <div className="hero-copy">
          <p className="eyebrow">PLATFORM OPS CONSOLE</p>
          <div className="title-row">
            <span className="hero-icon"><Crown size={24} strokeWidth={1.8} /></span>
            <h3>平台运营总台已升级为跨租户权限治理台</h3>
          </div>
          <p className="hero-description">
            当前以 {operatorName} 的平台身份查看所有租户的运行概况、权限风险、成员停用堆积与最近授权变更。
          </p>
          <div className="hero-actions">
            <button type="button" className="primary-btn" onClick={() => void loadConsole()} disabled={busy}>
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
            <small>切换后可直接进入租户工作台，继续处理成员与组织权限细节。</small>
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

      <section className="platform-governance-grid">
        {governanceCards.map((item) => (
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
              <h4>{selectedTenantSnapshot?.tenantName || '尚未选择租户'}</h4>
            </div>
            <ShieldAlert size={18} strokeWidth={1.8} />
          </div>
          <p className="tenant-focus-copy">
            {selectedTenantSnapshot
              ? `当前正在聚焦 ${selectedTenantSnapshot.tenantName || '未命名租户'}。你可以先在总台定位权限风险，再决定是否切换到租户工作台执行修复。`
              : '当前暂无可聚焦的租户，请先完成租户初始化。'}
          </p>
          <div className="tenant-focus-grid">
            <div className="tenant-focus-metric">
              <span>主物种</span>
              <strong>{selectedTenantSnapshot?.primarySpeciesCode || '未配置'}</strong>
            </div>
            <div className="tenant-focus-metric">
              <span>运营负责人</span>
              <strong>{selectedTenantOwner.displayName || selectedTenantOwner.identityId || selectedTenantOwner.openid || '未绑定'}</strong>
            </div>
            <div className="tenant-focus-metric">
              <span>启用成员</span>
              <strong>{selectedGovernanceStats.activeMemberCount || selectedTenantStats.memberCount || 0}</strong>
            </div>
            <div className="tenant-focus-metric">
              <span>权限风险</span>
              <strong>{selectedRiskFlags.length ? `${selectedRiskFlags.length} 项` : '健康'}</strong>
            </div>
            <div className="tenant-focus-metric">
              <span>未裁剪授权</span>
              <strong>{selectedGovernanceStats.unrestrictedMemberCount || 0}</strong>
            </div>
            <div className="tenant-focus-metric">
              <span>最近权限变更</span>
              <strong>{formatDateTime(selectedGovernanceStats.latestAuditAt)}</strong>
            </div>
          </div>
          <div className="platform-risk-list">
            {selectedRiskFlags.length ? selectedRiskFlags.map((flag) => (
              <span key={flag.code} className={`risk-pill risk-pill--${flag.tone || 'muted'}`}>{flag.label}</span>
            )) : <span className="risk-pill risk-pill--safe"><ShieldCheck size={14} /> 当前未发现显著权限风险</span>}
          </div>
          <p className="platform-governance-note">{buildRiskSummary(selectedRiskFlags)}</p>
          <div className="tenant-focus-actions">
            <button
              type="button"
              className="primary-btn"
              disabled={!canSwitchTenant || switching}
              onClick={() => {
                if (selectedTenantIdForSwitch) {
                  onSwitchTenant(selectedTenantIdForSwitch);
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
              <p className="panel-label">RISK SHORTLIST</p>
              <h4>优先治理租户</h4>
            </div>
            <UsersRound size={18} strokeWidth={1.8} />
          </div>
          <div className="tenant-switch-list">
            {prioritizedGovernanceTenants.length ? prioritizedGovernanceTenants.slice(0, 5).map((item, index) => {
              const active = item.tenant?._id === selectedTenantId;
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
                      {item.riskFlags.length} 项风险 · {item.stats.unrestrictedMemberCount || 0} 名未裁剪授权 · {item.stats.inactiveMemberCount || 0} 名停用成员
                    </small>
                  </div>
                  <span className={`tenant-switch-badge${attached ? ' is-attached' : ''}`}>
                    {attached ? '当前附带' : `优先级 ${index + 1}`}
                  </span>
                </button>
              );
            }) : (
              <div className="platform-empty">当前没有需要特别治理的租户。</div>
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
            <button type="button" className="text-btn" onClick={() => void loadConsole()} disabled={busy}>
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
                  const selected = item.tenant._id === selectedTenantSnapshot?._id;
                  const attached = matchesTenantContext(item, currentTenantContext);
                  return (
                    <tr key={item.tenant._id} className={selected ? 'table-row-focus' : ''}>
                      <td>
                        <button type="button" className="org-member-link" onClick={() => setSelectedTenantId(item.tenant._id)}>
                          <strong>{item.tenant.tenantName || '未命名租户'}</strong>
                          <small>{item.tenant.tenantCode || item.tenant._id}</small>
                        </button>
                        {attached ? <div className="table-tag">当前附带</div> : null}
                        {!attached && selected ? <div className="table-tag is-soft">观察对象</div> : null}
                      </td>
                      <td>{item.tenant.primarySpeciesCode || '未配置'}</td>
                      <td>{item.stats.farmCount || 0}</td>
                      <td>{item.stats.memberCount || 0}</td>
                      <td>{item.stats.openAlertCount || 0}</td>
                      <td>{item.stats.openTaskCount || 0}</td>
                      <td>{item.stats.latestProfit ? formatCurrency(item.stats.latestProfit.estimatedProfit) : '尚未生成'}</td>
                      <td>{item.owner?.displayName || item.owner?.identityId || item.owner?.openid || '未绑定'}</td>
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

        <Suspense fallback={<article className="panel-card bullet-panel platform-governance-panel"><div className="org-inline-empty">正在加载治理摘要与审计面板...</div></article>}>
          <PlatformGovernanceAside
            auditBusy={auditBusy}
            auditError={auditError}
            formatAuditActor={formatAuditActor}
            formatAuditTarget={formatAuditTarget}
            formatDateTime={formatDateTime}
            handleReloadAudit={() => setAuditReloadToken((value) => value + 1)}
            selectedAuditLogs={selectedAuditLogs}
            selectedAuditTenantId={selectedAuditTenantId}
            selectedAuditTenantName={selectedAuditTenantName}
            selectedGovernance={selectedGovernance}
            selectedRiskFlags={selectedRiskFlags}
          />
        </Suspense>
      </section>

      <section className="table-panel panel-card platform-governance-table">
        <div className="panel-header">
          <div>
            <p className="panel-label">PERMISSION GOVERNANCE MATRIX</p>
            <h4>跨租户权限治理矩阵</h4>
            <p className="table-subcopy">按租户巡检 OWNER 覆盖、停用成员堆积、未裁剪授权和最近权限操作。</p>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>租户</th>
                <th>ACTIVE / INACTIVE</th>
                <th>OWNER / MANAGER / TECH</th>
                <th>范围化授权</th>
                <th>风险标签</th>
                <th>最近权限变更</th>
              </tr>
            </thead>
            <tbody>
              {governanceItems.length ? governanceItems.map((item) => {
                const selected = item.tenant._id === selectedTenantId;
                return (
                  <tr key={item.tenant._id} className={selected ? 'table-row-focus' : ''}>
                    <td>
                      <button type="button" className="org-member-link" onClick={() => setSelectedTenantId(item.tenant._id)}>
                        <strong>{item.tenant.tenantName || '未命名租户'}</strong>
                        <small>{item.tenant.tenantCode || item.tenant._id}</small>
                      </button>
                    </td>
                    <td>{item.stats.activeMemberCount || 0} / {item.stats.inactiveMemberCount || 0}</td>
                    <td>{item.stats.ownerCount || 0} / {item.stats.managerCount || 0} / {item.stats.technicianCount || 0}</td>
                    <td>{item.stats.scopedMemberCount || 0} 人已裁剪；{item.stats.unrestrictedMemberCount || 0} 人全量可见</td>
                    <td>
                      <div className="platform-risk-list">
                        {item.riskFlags.length ? item.riskFlags.map((flag) => (
                          <span key={`${item.tenant._id}-${flag.code}`} className={`risk-pill risk-pill--${flag.tone || 'muted'}`}>{flag.label}</span>
                        )) : <span className="risk-pill risk-pill--safe">健康</span>}
                      </div>
                    </td>
                    <td>{item.latestAudit?.summary ? `${item.latestAudit.summary} · ${formatDateTime(item.latestAudit.createdAt)}` : '暂无记录'}</td>
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan="6">
                    <div className="platform-empty">当前没有可展示的权限治理数据。</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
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
            <h4>权限巡检视角</h4>
          </div>
          <p>按 OWNER 覆盖、未裁剪授权和停用成员堆积，对租户进行跨租户治理排序。</p>
        </article>
        <article className="feature-card feature-3">
          <div className="feature-heading">
            <span className="orbital-icon"><UsersRound size={18} strokeWidth={1.8} /></span>
            <h4>审计追踪视角</h4>
          </div>
          <p>基于最近权限变更记录，快速判断当前租户近期是否有人在做角色、状态或授权范围调整。</p>
        </article>
      </section>
    </div>
  );
}
