import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  BellRing,
  Blocks,
  Bot,
  Building2,
  ChartColumnBig,
  ChevronRight,
  ClipboardList,
  Crown,
  Factory,
  Gauge,

  LoaderCircle,
  LogOut,
  MonitorDot,
  Orbit,
  RefreshCcw,
  ShieldCheck,
  Siren,
  Sprout,
  UsersRound,
  Wrench,
} from 'lucide-react';
import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import {
  bootstrapSpeciesAssets,
  createFarm,
  createTenant,
  fetchSession,
  getAlertSummary,
  getProfitOverview,
  getTenantProfile,
  listFarms,
  listMyTasks,
  listSpeciesTemplates,
  switchTenant,
} from './services/api';

import { getCloudSession, getCurrentUser, signInAnonymously, signOut } from './services/cloudbase';
import PlatformConsolePage from './components/PlatformConsolePage';
import { navItems, pageData, runtimeMeta } from './data/mock';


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


const FALLBACK_TEMPLATES = [
  { speciesCode: 'pig', displayName: '生猪' },
  { speciesCode: 'broiler', displayName: '肉鸡' },
  { speciesCode: 'cattle', displayName: '肉牛' },
];

const PLATFORM_NAV_ITEM = {
  key: 'platform',
  label: '平台运营',
  description: '跨租户总览',
};


function App() {
  const [stage, setStage] = useState('booting');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [cloudUser, setCloudUser] = useState(null);
  const [templates, setTemplates] = useState(FALLBACK_TEMPLATES);
  const [workspace, setWorkspace] = useState(null);

  useEffect(() => {
    void bootstrap();
  }, []);

  async function bootstrap(options = {}) {
    const { anonymous = false } = options;
    setBusy(true);
    setError('');

    try {
      if (anonymous) {
        try {
          await signInAnonymously();
        } catch (signInError) {
          throw new Error(`匿名登录失败：${signInError.message || '请检查 CloudBase Web 认证配置'}`);
        }
      } else {
        const existingSession = await getCloudSession();
        if (!existingSession) {
          setStage('signed_out');
          return;
        }
      }

      const [nextCloudUser, nextSession] = await Promise.all([
        getCurrentUser().catch(() => null),
        fetchSession().catch((sessionError) => {
          throw new Error(`会话函数调用失败：${sessionError.message || '请检查云函数安全规则'}`);
        }),
      ]);

      setCloudUser(nextCloudUser);
      setSession(nextSession);

      const hasPlatformAccess = !!nextSession.platformAccess?.enabled;

      if (!hasPlatformAccess && (nextSession.needsOnboarding || !nextSession.currentTenantId)) {
        const speciesTemplates = await listSpeciesTemplates().catch(() => FALLBACK_TEMPLATES);
        setTemplates(speciesTemplates.length ? speciesTemplates : FALLBACK_TEMPLATES);
        setWorkspace(null);
        setStage('onboarding');
        return;
      }

      if (nextSession.currentTenantId) {
        await loadWorkspace(nextSession);
      } else {
        setWorkspace(null);
      }
      setStage('ready');

    } catch (nextError) {
      setError(nextError.message || '后台初始化失败');
      setStage(anonymous ? 'signed_out' : 'error');
    } finally {
      setBusy(false);
    }
  }

  async function loadWorkspace(nextSession = session) {
    const tenantId = nextSession?.currentTenantId;
    if (!tenantId) {
      setWorkspace(null);
      return;
    }

    const [tenantProfile, farmsResult, tasksResult, alertsResult, profitResult] = await Promise.all([
      getTenantProfile(tenantId),
      listFarms({ tenantId }),
      listMyTasks({ tenantId }),
      getAlertSummary({ tenantId }),
      getProfitOverview({ tenantId, limit: 1 }),
    ]);

    setWorkspace({
      tenantProfile,
      farms: farmsResult.items || [],
      tasks: tasksResult.items || [],
      alertSummary: alertsResult.summary || { openCount: 0, highCount: 0, closedCount: 0 },
      profitOverview: profitResult,
    });
  }

  async function handleAnonymousEnter() {
    await bootstrap({ anonymous: true });
  }

  async function handleRefresh() {
    setBusy(true);
    setError('');
    try {
      const nextSession = await fetchSession();
      setSession(nextSession);
      if (nextSession.currentTenantId) {
        await loadWorkspace(nextSession);
      } else {
        setWorkspace(null);
      }
      setStage(nextSession.needsOnboarding && !nextSession.platformAccess?.enabled ? 'onboarding' : 'ready');
    } catch (nextError) {

      setError(nextError.message || '刷新失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleSwitchTenant(tenantId) {
    setBusy(true);
    setError('');
    try {
      await switchTenant(tenantId);
      const nextSession = await fetchSession();
      setSession(nextSession);
      if (nextSession.currentTenantId) {
        await loadWorkspace(nextSession);
      } else {
        setWorkspace(null);
      }
      setStage(nextSession.needsOnboarding && !nextSession.platformAccess?.enabled ? 'onboarding' : 'ready');
      window.location.hash = '#/dashboard';
    } catch (nextError) {
      setError(nextError.message || '租户切换失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {

    setBusy(true);
    try {
      await signOut();
      setSession(null);
      setCloudUser(null);
      setWorkspace(null);
      setStage('signed_out');
    } catch (nextError) {
      setError(nextError.message || '退出失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleOnboardingSubmit(form) {
    setBusy(true);
    setError('');
    try {
      const tenantResult = await createTenant({
        tenantName: form.tenantName,
        displayName: form.displayName,
        primarySpeciesCode: form.speciesCode,
      });
      const tenant = tenantResult.tenant;

      const farmResult = await createFarm({
        tenantId: tenant._id,
        farmName: form.farmName,
        speciesCodes: [form.speciesCode],
      });
      const farm = farmResult.farm;

      await bootstrapSpeciesAssets({
        tenantId: tenant._id,
        farmId: farm._id,
        speciesCode: form.speciesCode,
      });

      await bootstrap();
      window.location.hash = '#/dashboard';
    } catch (nextError) {
      setError(nextError.message || '初始化失败');
    } finally {
      setBusy(false);
    }
  }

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
        items: navItems,
      }] : []),
    ]
    : [{
      key: 'tenant-section',
      title: '租户后台',
      description: workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId || '当前租户工作面',
      items: navItems,
    }];
  const landingPath = platformEnabled ? '/platform' : '/dashboard';

  const contextOptions = useMemo(() => ({

    tenants: [workspace?.tenantProfile?.tenant?.tenantName || (platformEnabled ? '平台总览' : session?.currentTenantId) || '待初始化'],
    farms: (workspace?.farms || []).map((item) => item.farmName) || [],
    species: templates.map((item) => item.displayName || item.speciesCode),
  }), [workspace, session, templates, platformEnabled]);


  if (stage === 'booting') {
    return <StateScreen title="正在恢复后台会话" description="正在检查 CloudBase 登录态与租户上下文。" loading />;
  }

  if (stage === 'signed_out') {
    return (
      <StateScreen
        title="登录 Web 管理后台"
        description="当前已启用 CloudBase 匿名登录，可先用匿名身份进入并完成租户初始化；后续可继续接入账号密码或短信登录。"
        actionLabel="匿名进入后台"
        onAction={handleAnonymousEnter}
        loading={busy}
        error={error}
      />
    );
  }

  if (stage === 'error') {
    return (
      <StateScreen
        title="后台初始化失败"
        description="云函数或认证会话暂时未就绪，可以重试恢复，或重新进入匿名登录。"
        actionLabel="重新恢复"
        onAction={() => bootstrap()}
        loading={busy}
        error={error}
        secondaryLabel="匿名进入"
        onSecondary={handleAnonymousEnter}
      />
    );
  }

  if (stage === 'onboarding') {
    return (
      <OnboardingScreen
        busy={busy}
        error={error}
        templates={templates}
        onSubmit={handleOnboardingSubmit}
        onBack={handleSignOut}
        cloudUser={cloudUser}
      />
    );
  }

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
                    : `${session?.identityType || 'CLOUDBASE'} · ${runtimeMeta.functions.length} 个云函数在线`}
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
                  <FilterSelect label="租户" options={contextOptions.tenants} />
                  <FilterSelect label="场区" options={contextOptions.farms.length ? contextOptions.farms : ['待创建场区']} />
                  <FilterSelect label="物种" options={contextOptions.species.length ? contextOptions.species : ['待导入能力包']} />
                </div>
              )}
              <div className="top-actions">
                <button type="button" className="ghost-btn" onClick={handleRefresh} disabled={busy}>
                  {busy ? <LoaderCircle size={16} className="spin" /> : <RefreshCcw size={16} />}
                  刷新
                </button>
                <button type="button" className="ghost-btn" onClick={handleSignOut} disabled={busy}>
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
                  当前用户：{getUserLabel(cloudUser, session)}；当前视角：平台运营总台。
                  {session?.currentTenantId
                    ? ` 本次会话附带租户上下文 ${workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId}，仅用于需要下钻租户链路时联调。`
                    : ' 当前未附带任何租户上下文，将保持跨租户总览视角。'}
                </p>
              ) : (
                <p>
                  当前用户：{getUserLabel(cloudUser, session)}；当前租户：{workspace?.tenantProfile?.tenant?.tenantName || '未绑定'}。
                </p>
              )}
            </div>
            <div className="identity-pills">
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

          <Routes>
            <Route path="/" element={<Navigate to={landingPath} replace />} />
            {platformEnabled ? (
              <Route path="/platform" element={<PlatformConsolePage session={session} switching={busy} onSwitchTenant={handleSwitchTenant} />} />
            ) : null}

            {navItems.map((item) => (
              <Route
                key={item.key}
                path={`/${item.key}`}
                element={<GenericPage pageKey={item.key} session={session} workspace={workspace} onRefresh={handleRefresh} />}
              />
            ))}

          </Routes>
        </main>
      </div>
    </HashRouter>
  );
}

function GenericPage({ pageKey, session, workspace, onRefresh }) {
  const Icon = iconMap[pageKey] || Gauge;
  const page = buildPageModel(pageKey, workspace, session);
  const platformMode = !!session?.platformAccess?.enabled;
  const tenantLabel = workspace?.tenantProfile?.tenant?.tenantName || session?.currentTenantId || '待初始化';

  return (
    <div className="page-wrap">
      {platformMode ? (
        <section className="drill-banner panel-card">
          <div>
            <p className="panel-label">DRILL-DOWN MODE</p>
            <h4>当前正在以平台账号下钻租户：{tenantLabel}</h4>
            <p>这里展示的是单租户业务链路明细，不代表平台运营总台的跨租户总览。</p>
          </div>
          <button type="button" className="secondary-btn" onClick={() => { window.location.hash = '#/platform'; }}>
            返回平台总台
          </button>
        </section>
      ) : null}

      <section className="hero-panel">

        <div className="hero-copy">
          <p className="eyebrow">{page.eyebrow}</p>
          <div className="title-row">
            <span className="hero-icon"><Icon size={24} strokeWidth={1.8} /></span>
            <h3>{page.title}</h3>
          </div>
          <p className="hero-description">{page.description}</p>
          <div className="hero-actions">
            <button type="button" className="primary-btn" onClick={onRefresh}>{page.primaryAction}</button>
            <button type="button" className="secondary-btn" onClick={() => { window.location.hash = '#/config'; }}>{page.secondaryAction}</button>
          </div>
        </div>

        <div className="hero-side">
          <div className="hero-side-card angle-top">
            <span>{platformMode ? '附带租户' : '当前租户'}</span>
            <strong>{tenantLabel}</strong>
            <small>{platformMode ? '平台账号下钻视角' : `${session?.identityType || 'CLOUDBASE'} 身份已接入`}</small>
          </div>
          <div className="hero-side-card angle-bottom">
            <span>{platformMode ? '访问模式' : '业务链路'}</span>
            <strong>{platformMode ? '平台总台 → 租户下钻' : '监测 → 预警 → 任务 → 利润'}</strong>
            <small>{platformMode ? '如需跨租户总览，请返回“平台运营”页面' : '现有云函数与 Web 后台共用同一环境'}</small>
          </div>
        </div>
      </section>


      <section className="metric-grid">
        {page.heroMetrics.map((item) => (
          <article key={item.label} className="metric-card">
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <small>{item.delta}</small>
          </article>
        ))}
      </section>

      <section className="feature-grid">
        {page.featureCards.map((item, index) => (
          <article key={item.title} className={`feature-card feature-${index + 1}`}>
            <div className="feature-heading">
              <OrbitalIcon index={index} />
              <h4>{item.title}</h4>
            </div>
            <p>{item.body}</p>
          </article>
        ))}
      </section>

      <section className="content-grid">
        <article className="table-panel panel-card span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">KEY TABLE</p>
              <h4>{page.table.title}</h4>
            </div>
            <button type="button" className="text-btn" onClick={onRefresh}>
              重新拉取
              <ChevronRight size={16} strokeWidth={1.8} />
            </button>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {page.table.columns.map((column) => (
                    <th key={column}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.table.rows.map((row, rowIndex) => (
                  <tr key={`${page.table.title}-${rowIndex}`}>
                    {row.map((cell, cellIndex) => (
                      <td key={`${cell}-${cellIndex}`}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        {page.panels.map((panel) => (
          <article key={panel.title} className="panel-card bullet-panel">
            <div className="panel-header compact">
              <div>
                <p className="panel-label">ACTION NOTES</p>
                <h4>{panel.title}</h4>
              </div>
            </div>
            <ul>
              {panel.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <section className="footer-strip">
        <article className="runtime-panel panel-card">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">RUNTIME META</p>
              <h4>CloudBase 联调状态</h4>
            </div>
            <Bot size={18} strokeWidth={1.8} />
          </div>
          <div className="status-grid">
            <BadgePill label="envId" value={runtimeMeta.envId} />
            <BadgePill label="region" value={runtimeMeta.region} />
            <BadgePill label="tenant" value={workspace?.tenantProfile?.tenant?.tenantCode || '待生成'} />
          </div>
        </article>

        <article className="runtime-panel panel-card">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">FUNCTION HEALTH</p>
              <h4>已部署云函数</h4>
            </div>
            <ShieldCheck size={18} strokeWidth={1.8} />
          </div>
          <div className="function-list">
            {runtimeMeta.functions.map((item) => (
              <div key={item.name} className="function-chip">
                <span>{item.name}</span>
                <strong>{item.status}</strong>
              </div>
            ))}
          </div>
        </article>
      </section>
    </div>
  );
}

function FilterSelect({ label, options }) {
  return (
    <label className="filter-select">
      <span>{label}</span>
      <select defaultValue={options[0]} disabled>
        {options.map((item) => (
          <option key={item} value={item}>{item}</option>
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

function OnboardingScreen({ busy, error, templates, onSubmit, onBack, cloudUser }) {
  const [form, setForm] = useState({
    tenantName: '',
    farmName: '',
    displayName: '',
    speciesCode: templates[0]?.speciesCode || 'pig',
  });

  useEffect(() => {
    setForm((current) => ({
      ...current,
      speciesCode: current.speciesCode || templates[0]?.speciesCode || 'pig',
    }));
  }, [templates]);

  return (
    <div className="auth-screen">
      <div className="auth-panel wide">
        <div className="auth-copy">
          <p className="auth-kicker">FIRST-TIME SETUP</p>
          <h1>创建 Web 管理后台的首个租户</h1>
          <p>
            当前登录身份：{getUserLabel(cloudUser)}。完成企业、首个场区和物种能力包初始化后，Web 后台将直接接入真实租户数据。
          </p>
          <div className="template-grid">
            {templates.map((item) => {
              const active = form.speciesCode === item.speciesCode;
              return (
                <button
                  key={item.speciesCode}
                  type="button"
                  className={`template-chip${active ? ' is-active' : ''}`}
                  onClick={() => setForm((current) => ({ ...current, speciesCode: item.speciesCode }))}
                >
                  <Sprout size={16} />
                  {item.displayName || item.speciesCode}
                </button>
              );
            })}
          </div>
        </div>

        <div className="auth-form-card">
          <label className="field-block">
            <span>企业名称</span>
            <input value={form.tenantName} onChange={(event) => setForm({ ...form, tenantName: event.target.value })} placeholder="例如：牧云智养示范场" />
          </label>
          <label className="field-block">
            <span>首个养殖场</span>
            <input value={form.farmName} onChange={(event) => setForm({ ...form, farmName: event.target.value })} placeholder="例如：崇明一场" />
          </label>
          <label className="field-block">
            <span>管理员称呼</span>
            <input value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} placeholder="例如：运营负责人" />
          </label>
          {error ? <p className="error-copy">{error}</p> : null}
          <div className="auth-actions">
            <button type="button" className="secondary-btn" onClick={onBack} disabled={busy}>返回登录</button>
            <button type="button" className="primary-btn" onClick={() => onSubmit(form)} disabled={busy || !form.tenantName || !form.farmName}>
              {busy ? <LoaderCircle size={16} className="spin" /> : <BadgeCheck size={16} />}
              完成初始化
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function StateScreen({ title, description, actionLabel, onAction, loading, error, secondaryLabel, onSecondary }) {
  return (
    <div className="auth-screen">
      <div className="auth-panel">
        <div className="auth-copy">
          <p className="auth-kicker">CLOUDBASE WEB ADMIN</p>
          <h1>{title}</h1>
          <p>{description}</p>
          <div className="auth-meta-grid">
            <div>
              <span>环境</span>
              <strong>{runtimeMeta.envId}</strong>
            </div>
            <div>
              <span>地域</span>
              <strong>{runtimeMeta.region}</strong>
            </div>
            <div>
              <span>静态域名</span>
              <strong>{runtimeMeta.staticDomain.replace('https://', '')}</strong>
            </div>
          </div>
          {error ? <p className="error-copy">{error}</p> : null}
        </div>
        <div className="auth-form-card center">
          <button type="button" className="primary-btn full" onClick={onAction} disabled={loading}>
            {loading ? <LoaderCircle size={16} className="spin" /> : <ShieldCheck size={16} />}
            {actionLabel}
          </button>
          {secondaryLabel ? (
            <button type="button" className="secondary-btn full" onClick={onSecondary} disabled={loading}>
              <RefreshCcw size={16} />
              {secondaryLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function buildPageModel(pageKey, workspace, session) {
  const tenant = workspace?.tenantProfile?.tenant || {};
  const attachedTenantLabel = tenant.tenantName || session?.currentTenantId || '未附带';

  if (pageKey !== 'dashboard') {
    const basePage = pageData[pageKey];
    if (session?.platformAccess?.enabled) {
      return {
        ...basePage,
        eyebrow: 'TENANT DRILL-DOWN',
        description: `当前为平台运营账号下的租户下钻页，正在查看 ${attachedTenantLabel} 的业务数据。${basePage.description}`,
        primaryAction: '刷新租户视图',
        secondaryAction: '返回配置中心',
      };
    }
    return basePage;
  }

  const summary = workspace?.tenantProfile?.summary || { farmCount: 0, unitCount: 0 };
  const tasks = workspace?.tasks || [];
  const alertSummary = workspace?.alertSummary || { openCount: 0, highCount: 0, closedCount: 0 };
  const latestProfit = workspace?.profitOverview?.latest || {};
  const farms = workspace?.farms || [];


  if (session?.platformAccess?.enabled) {
    return {
      ...pageData.dashboard,
      title: '平台协同工作台',
      description: `当前账号以平台运营身份登录。这里展示的是附带租户上下文 ${attachedTenantLabel} 的协同摘要，用于从总后台快速下钻租户链路。`,
      heroMetrics: [
        { label: '平台角色', value: session?.platformAccess?.role || 'VIEWER', delta: `${session?.platformAccess?.scope || 'ALL'} 范围` },
        { label: '附带租户', value: attachedTenantLabel, delta: tenant.tenantCode ? `tenantCode ${tenant.tenantCode}` : '当前未附带固定租户' },
        { label: '开放预警', value: String(alertSummary.openCount || 0), delta: `高风险 ${alertSummary.highCount || 0} 条` },
        { label: '最近利润', value: formatCurrency(latestProfit.estimatedProfit), delta: latestProfit.snapshotDate || '尚未生成利润快照' },
      ],
      featureCards: [
        { title: '平台身份已生效', body: `主身份 ${session?.principalId || '未获取'} 已进入平台总台，租户页面仅作为下钻视图，不再作为默认首页。` },
        { title: '附带租户摘要', body: `当前可见场区 ${summary.farmCount || 0} 个、在养单元 ${summary.unitCount || 0} 个，便于排查租户侧链路。` },
        { title: 'CloudBase 环境就绪', body: `${runtimeMeta.envId} 已启用匿名登录与 publishable key，可继续扩展账号密码或短信登录。` },
      ],
      table: {
        title: '附带租户待办（联调视图）',
        columns: ['任务', '来源', '负责场区', '状态', '截止时间'],
        rows: tasks.length
          ? tasks.slice(0, 6).map((item) => [
            item.title || '未命名任务',
            item.source || 'MANUAL',
            item.farmId || '未指定',
            item.status || 'OPEN',
            item.dueAt ? item.dueAt.slice(5, 16).replace('T', ' ') : '待定',
          ])
          : [['暂无任务', '系统', tenant.defaultFarmId || '未指定', 'IDLE', '—']],
      },
      panels: [
        {
          title: '平台模式说明',
          items: [
            '默认首页已切换为平台运营总台，避免与租户驾驶舱混淆。',
            `当前附带租户：${attachedTenantLabel}`,
            `已关闭预警：${alertSummary.closedCount || 0} 条`,
          ],
        },
        {
          title: '建议下一步',
          items: [
            '优先从“平台运营”页查看跨租户总览与风险积压。',
            '需要核查单租户链路时，再进入对应租户页查看详细数据。',
            '后续可继续补充真正的租户切换器，而不是只展示当前上下文。',
          ],
        },
      ],
    };
  }

  return {
    ...pageData.dashboard,
    title: `${tenant.tenantName || '未命名租户'} 的经营驾驶舱已接入真实租户会话`,
    description: `当前 Web 后台已经通过 CloudBase 登录态调用 authSession 与 bff。主身份 ${session?.principalId || '未获取'}，可直接进入租户、场区、预警与利润链路。`,
    heroMetrics: [
      { label: '场区数量', value: String(summary.farmCount || 0), delta: farms[0]?.farmName ? `默认场区 ${farms[0].farmName}` : '等待新增场区' },
      { label: '在养单元', value: String(summary.unitCount || 0), delta: tenant.primarySpeciesCode ? `主物种 ${tenant.primarySpeciesCode}` : '等待配置单元' },
      { label: '开放预警', value: String(alertSummary.openCount || 0), delta: `高风险 ${alertSummary.highCount || 0} 条` },
      { label: '预计利润', value: formatCurrency(latestProfit.estimatedProfit), delta: latestProfit.snapshotDate || '尚未生成利润快照' },
    ],
    featureCards: [
      { title: '真实租户概况', body: `tenantCode：${tenant.tenantCode || '待生成'}，当前成员角色：${session?.currentMembership?.role || 'OWNER'}` },
      { title: '任务链路联动', body: `当前待处理任务 ${tasks.length} 条，预警闭环与工作台任务共用同一 BFF。` },
      { title: 'CloudBase 环境就绪', body: `${runtimeMeta.envId} 已启用匿名登录与 publishable key，可继续升级为账号密码登录。` },
    ],
    table: {
      title: '我的待办闭环（真实数据）',
      columns: ['任务', '来源', '负责场区', '状态', '截止时间'],
      rows: tasks.length
        ? tasks.slice(0, 6).map((item) => [
          item.title || '未命名任务',
          item.source || 'MANUAL',
          item.farmId || '未指定',
          item.status || 'OPEN',
          item.dueAt ? item.dueAt.slice(5, 16).replace('T', ' ') : '待定',
        ])
        : [['暂无任务', '系统', tenant.defaultFarmId || '未指定', 'IDLE', '—']],
    },
    panels: [
      {
        title: '实时租户提示',
        items: [
          `当前租户：${tenant.tenantName || '未初始化'}`,
          `默认场区：${tenant.defaultFarmId || '尚未设定'}`,
          `已关闭预警：${alertSummary.closedCount || 0} 条`,
        ],
      },
      {
        title: '继续完善建议',
        items: [
          '先在配置中心补齐场区、单元与预警规则',
          '监控中心录入首批指标后再观察预警联动',
          '经营分析录入成本与行情后生成利润快照',
        ],
      },
    ],
  };

}

function formatCurrency(value) {
  const amount = Number(value) || 0;
  return `¥ ${amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
}

function getUserLabel(cloudUser, session) {
  return cloudUser?.email
    || cloudUser?.phone
    || cloudUser?.user_metadata?.name
    || cloudUser?.user_metadata?.nickname
    || session?.userProfile?.displayName
    || session?.principalId
    || '匿名用户';
}

function OrbitalIcon({ index }) {
  const icons = [Factory, Siren, ClipboardList, Building2, Orbit, Gauge];
  const Icon = icons[index % icons.length];
  return <span className="orbital-icon"><Icon size={18} strokeWidth={1.8} /></span>;
}

export default App;
