import { Suspense, lazy, useMemo } from 'react';
import {
  BellRing,
  Blocks,
  ChartColumnBig,
  Crown,
  Gauge,
  LoaderCircle,
  LogOut,
  MonitorDot,
  RefreshCcw,
  UsersRound,
  Wrench,
} from 'lucide-react';
import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { runtimeMeta } from '../config/runtime';

const TENANT_NAV_ITEMS = [
  { key: 'dashboard', label: '工作台', description: '总览与待办' },
  { key: 'monitoring', label: '监控中心', description: '监测与补录' },
  { key: 'alerts', label: '预警中心', description: '风险闭环' },
  { key: 'analysis', label: '经营分析', description: '成本、行情、利润' },
  { key: 'config', label: '配置中心', description: '主数据与规则' },
  { key: 'organization', label: '组织权限', description: '成员、租户、授权' },
  { key: 'system', label: '系统状态', description: '接线状态与能力边界' },
];

const PlatformConsolePage = lazy(() => import('./PlatformConsolePage'));

const DashboardPage = lazy(() => import('./DashboardPage'));
const MonitoringPage = lazy(() => import('./MonitoringPage'));
const AlertsPage = lazy(() => import('./AlertsPage'));
const AnalysisPage = lazy(() => import('./AnalysisPage'));
const ConfigPage = lazy(() => import('./ConfigPage'));
const OrganizationPage = lazy(() => import('./OrganizationPage'));
const SystemPage = lazy(() => import('./SystemPage'));

const iconMap = {
  platform: Crown,
  dashboard: Gauge,
  monitoring: MonitorDot,
  alerts: BellRing,
  analysis: ChartColumnBig,
  config: Blocks,
  organization: UsersRound,
  system: Wrench,
};

const PLATFORM_NAV_ITEM = {
  key: 'platform',
  label: '平台运营',
  description: '跨租户总览',
};

function AppShell({
  busy,
  cloudUser,
  error,
  onRefresh,
  onSignOut,
  onSwitchTenant,
  session,
  templates,
  userLabel,
  workspace,
}) {
  const platformEnabled = !!session?.platformAccess?.enabled;
  const hasTenantContext = !!session?.currentTenantId;

  const platformNavSections = platformEnabled
    ? [
      {
        key: 'platform-section',
        title: '平台总台',
        description: '跨租户总览与运营视角',
        items: [PLATFORM_NAV_ITEM],
      },
      ...(hasTenantContext ? [{
        key: 'tenant-section',
        title: '租户下钻',
        description: workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId || '当前附带租户上下文',
        items: TENANT_NAV_ITEMS,

      }] : []),
    ]
    : [{
      key: 'tenant-section',
      title: '租户后台',
      description: workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId || '当前租户工作面',
      items: TENANT_NAV_ITEMS,
    }];


  const landingPath = platformEnabled ? '/platform' : '/dashboard';

  const tenantFilterOptions = useMemo(() => {
    const memberships = Array.isArray(session?.memberships) ? session.memberships : [];
    const tenantMap = session?.tenants || {};
    const tenantList = Array.isArray(session?.tenantList) ? session.tenantList : [];
    return memberships
      .filter((item) => item.status === 'ACTIVE')
      .map((item) => {
        const tenant = tenantMap[item.tenantId] || tenantList.find((tenantItem) => tenantItem._id === item.tenantId) || {};
        return {
          value: item.tenantId,
          label: tenant.tenantName || item.tenantId,
        };
      });
  }, [session]);

  const contextOptions = useMemo(() => ({
    farms: (workspace?.farms || []).map((item) => item.farmName) || [],
    species: templates.map((item) => item.displayName || item.speciesCode),
  }), [workspace, templates]);

  return (
    <HashRouter>
      <div className="app-shell">
        <aside className="sidebar">
          <div className="brand-block">
            <p className="brand-kicker">MUYUN OPS</p>
            <h1>{platformEnabled ? '牧云平台运营总台' : '牧云智养后台'}</h1>
            <p className="brand-copy">
              {platformEnabled
                ? '当前为平台运营视角，可跨租户查看总体运行、组织规模与风险积压，并按需下钻到附带租户上下文。'
                : '以 CloudBase 匿名身份快速进入，并复用现有租户、预警、任务与利润链路。'}
            </p>
          </div>

          <nav className="nav-stack">
            {platformNavSections.map((section) => (
              <details
                key={section.key}
                className={`nav-section${platformEnabled && section.key === 'tenant-section' ? ' is-drill' : ''}`}
                open
              >
                <summary className="nav-section-head">
                  <div className="nav-section-copy">
                    <span>{platformEnabled ? 'MODE SPLIT' : 'WORKSPACE'}</span>
                    <strong>{section.title}</strong>
                    <small>{section.description}</small>
                  </div>
                  {platformEnabled ? (
                    <em className="nav-section-badge">{section.key === 'tenant-section' ? '下钻中' : '总览中'}</em>
                  ) : null}
                </summary>
                <div className="nav-section-items">
                  {section.items.map((item) => {
                    const Icon = iconMap[item.key];
                    return (
                      <NavLink
                        key={item.key}
                        to={`/${item.key}`}
                        className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
                      >
                        <span className="nav-icon"><Icon size={18} strokeWidth={1.8} /></span>
                        <span>
                          <strong>{item.label}</strong>
                          <small>{item.description}</small>
                        </span>
                      </NavLink>
                    );
                  })}
                </div>
              </details>
            ))}
          </nav>

          <div className="sidebar-footer">
            <div className="status-card">
              <span className="status-dot" />
              <div>
                <strong>{platformEnabled ? '平台运营总台' : (workspace?.tenantProfile?.tenant?.tenantName || '待初始化租户')}</strong>
                <p>
                  {platformEnabled
                    ? `${session?.platformAccess?.role || 'VIEWER'} · ${hasTenantContext ? `已附带 ${workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId}` : '跨租户总览模式'}`
                    : `${session?.identityType || 'CLOUDBASE'} · ${runtimeMeta.functions.length} 个核心云函数已接线`}
                </p>
              </div>
            </div>
          </div>
        </aside>

        <main className="main-panel">
          <header className="context-bar">
            <div>
              <p className="bar-label">{platformEnabled ? 'PLATFORM OPERATIONS HUB' : 'LIVE CONTROL ROOM'}</p>
              <h2>{platformEnabled ? '平台运营总台' : runtimeMeta.appName}</h2>
            </div>
            <div className="context-actions">
              {platformEnabled ? (
                <div className="identity-pills">
                  <BadgePill label="platformRole" value={session?.platformAccess?.role || 'VIEWER'} />
                  <BadgePill label="scope" value={session?.platformAccess?.scope || 'ALL'} />
                  <BadgePill label="tenantContext" value={workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId || '未附带'} />
                </div>
              ) : (
                <div className="filters">
                  <FilterSelect
                    label="租户"
                    options={tenantFilterOptions.length ? tenantFilterOptions : [{ value: session?.currentTenantId || '', label: workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId || '待初始化' }]}
                    value={session?.currentTenantId || tenantFilterOptions[0]?.value || ''}
                    onChange={(nextTenantId) => { void onSwitchTenant(nextTenantId); }}
                    disabled={busy || tenantFilterOptions.length <= 1}
                  />
                  <FilterSelect label="场区" options={contextOptions.farms.length ? contextOptions.farms : ['待创建场区']} />
                  <FilterSelect label="物种" options={contextOptions.species.length ? contextOptions.species : ['待导入能力包']} />
                </div>
              )}
              <div className="top-actions">
                <button type="button" className="ghost-btn" onClick={onRefresh} disabled={busy}>
                  {busy ? <LoaderCircle size={16} className="spin" /> : <RefreshCcw size={16} />}
                  刷新
                </button>
                <button type="button" className="ghost-btn" onClick={onSignOut} disabled={busy}>
                  <LogOut size={16} />
                  退出
                </button>
              </div>
            </div>
          </header>

          <section className="identity-strip panel-card">
            <div className="identity-copy">
              <p className="panel-label">{platformEnabled ? 'PLATFORM SESSION' : 'SESSION BINDING'}</p>
              <h4>{platformEnabled ? '当前正在查看运营方总后台' : '已接入真实 CloudBase 登录态'}</h4>
              {platformEnabled ? (
                <p>
                  当前用户：{userLabel}；当前视角：平台运营总台。
                  {session?.currentTenantId
                    ? ` 本次会话附带租户上下文 ${workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId}，仅用于需要下钻租户链路时联调。`
                    : ' 当前未附带任何租户上下文，将保持跨租户总览视角。'}
                </p>
              ) : (
                <p>
                  当前用户：{userLabel}；当前租户：{workspace?.tenantProfile?.tenant?.tenantName || '未绑定'}。
                </p>
              )}
            </div>
            <div className="identity-pills">
              <BadgePill label="profileCode" value={session?.userProfile?.profileCode || '未建档'} />
              <BadgePill label="principalId" value={session?.principalId || '未获取'} />
              {platformEnabled ? (
                <>
                  <BadgePill label="platformScope" value={session?.platformAccess?.scope || 'ALL'} />
                  <BadgePill label="tenantContext" value={workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId || '未附带'} />
                  <BadgePill label="platformRole" value={session?.platformAccess?.role || 'VIEWER'} />
                </>
              ) : (
                <BadgePill label="currentTenantId" value={session?.currentTenantId || '未选择'} />
              )}
              <BadgePill label="staticDomain" value={runtimeMeta.staticDomain.replace('https://', '')} />
            </div>
          </section>

          {error ? (
            <section className="toast-error panel-card">
              <strong>最近一次操作提示</strong>
              <p>{error}</p>
            </section>
          ) : null}

          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<Navigate to={landingPath} replace />} />
              {platformEnabled ? (
                <Route
                  path="/platform"
                  element={<PlatformConsolePage session={session} switching={busy} onSwitchTenant={onSwitchTenant} />}
                />
              ) : null}
              <Route
                path="/dashboard"
                element={(
                  <DashboardPage
                    session={session}
                    workspace={workspace}
                    busy={busy}
                    onRefresh={onRefresh}
                  />
                )}
              />
              <Route
                path="/monitoring"
                element={(
                  <MonitoringPage
                    session={session}
                    workspace={workspace}
                    templates={templates}
                    busy={busy}
                    onRefresh={onRefresh}
                  />
                )}
              />
              <Route
                path="/alerts"
                element={(
                  <AlertsPage
                    session={session}
                    workspace={workspace}
                    templates={templates}
                    busy={busy}
                    onRefresh={onRefresh}
                  />
                )}
              />
              <Route
                path="/analysis"
                element={(
                  <AnalysisPage
                    session={session}
                    workspace={workspace}
                    templates={templates}
                    busy={busy}
                    onRefresh={onRefresh}
                  />
                )}
              />
              <Route
                path="/config"
                element={(
                  <ConfigPage
                    session={session}
                    workspace={workspace}
                    templates={templates}
                    busy={busy}
                    onRefresh={onRefresh}
                  />
                )}
              />
              <Route
                path="/organization"
                element={(
                  <OrganizationPage
                    session={session}
                    workspace={workspace}
                    busy={busy}
                    onRefresh={onRefresh}
                    onSwitchTenant={onSwitchTenant}
                  />
                )}
              />
              <Route
                path="/system"
                element={(
                  <SystemPage
                    session={session}
                    workspace={workspace}
                    busy={busy}
                    onRefresh={onRefresh}
                  />
                )}
              />
            </Routes>
          </Suspense>
        </main>
      </div>
    </HashRouter>
  );
}

function RouteLoadingFallback() {
  return (
    <div className="page-wrap">
      <section className="panel-card org-empty-state">
        <LoaderCircle size={20} className="spin" />
        <div>
          <h4>正在加载页面模块</h4>
          <p>首次进入对应页面时会按需拉取业务代码，请稍候。</p>
        </div>
      </section>
    </div>
  );
}

function FilterSelect({ label, options, value, onChange, disabled = true }) {
  const normalizedOptions = options.map((item) => (
    typeof item === 'string'
      ? { value: item, label: item }
      : item
  ));
  const selectedValue = value ?? normalizedOptions[0]?.value ?? '';

  return (
    <label className="filter-select">
      <span>{label}</span>
      <select value={selectedValue} onChange={(event) => onChange?.(event.target.value)} disabled={disabled}>
        {normalizedOptions.map((item) => (
          <option key={item.value} value={item.value}>{item.label}</option>
        ))}
      </select>
    </label>
  );
}

function BadgePill({ label, value }) {
  return (
    <div className="status-pill">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export default AppShell;
