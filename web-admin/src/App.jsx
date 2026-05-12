import { Suspense, lazy, useEffect, useState } from 'react';
import {
  BadgeCheck,
  LoaderCircle,
  RefreshCcw,
  ShieldCheck,
  Sprout,
} from 'lucide-react';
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
import { getCloudSession, getCurrentUser, signInWithAccountPassword, signOut } from './services/cloudbase';
import { runtimeMeta } from './config/runtime';

const AppShell = lazy(() => import('./components/AppShell'));

async function safeLoadSpeciesTemplates() {
  try {
    return await listSpeciesTemplates();
  } catch {
    return [];
  }
}

function App() {
  const [stage, setStage] = useState('booting');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [cloudUser, setCloudUser] = useState(null);
  const [templates, setTemplates] = useState([]);

  const [workspace, setWorkspace] = useState(null);

  useEffect(() => {
    void bootstrap();
  }, []);

  async function bootstrap() {
    setBusy(true);
    setError('');

    try {
      const existingSession = await getCloudSession();
      if (!existingSession) {
        setSession(null);
        setCloudUser(null);
        setWorkspace(null);
        setStage('signed_out');
        return;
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
        const speciesTemplates = await safeLoadSpeciesTemplates();
        setTemplates(speciesTemplates);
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
      setStage('error');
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

    const [tenantProfile, farmsResult, tasksResult, alertsResult, profitResult, speciesTemplates] = await Promise.all([
      getTenantProfile(tenantId),
      listFarms({ tenantId }),
      listMyTasks({ tenantId }),
      getAlertSummary({ tenantId }),
      getProfitOverview({ tenantId, limit: 1 }),
      safeLoadSpeciesTemplates(),
    ]);

    setTemplates(speciesTemplates);

    setWorkspace({
      tenantProfile,
      farms: farmsResult.items || [],
      tasks: tasksResult.items || [],
      alertSummary: alertsResult.summary || { openCount: 0, highCount: 0, closedCount: 0 },
      profitOverview: profitResult,
    });
  }

  async function handleAccountSignIn(credentials) {
    setBusy(true);
    setError('');
    try {
      await signInWithAccountPassword(credentials);
      await bootstrap();
    } catch (nextError) {
      setError(nextError.message || '账号密码登录失败');
      setStage('signed_out');
    } finally {
      setBusy(false);
    }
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
    if (!tenantId || tenantId === session?.currentTenantId) {
      return;
    }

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

  const userLabel = getUserLabel(cloudUser, session);

  if (stage === 'booting') {
    return <StateScreen title="正在恢复后台会话" description="正在检查 CloudBase 登录态与租户上下文。" loading />;
  }

  if (stage === 'signed_out') {
    return (
      <LoginScreen
        title="登录 Web 管理后台"
        description="当前后台已切换为 CloudBase 账号密码登录主路径。请输入用户名或邮箱与密码；如果 Web 认证仍未开通，请先在环境侧启用账号密码登录。"
        busy={busy}
        error={error}
        onSubmit={handleAccountSignIn}
      />
    );
  }

  if (stage === 'error') {
    return (
      <LoginScreen
        title="后台初始化失败"
        description="当前无法恢复后台会话。你可以先重试检测现有登录态，或重新输入账号密码登录。"
        busy={busy}
        error={error}
        onSubmit={handleAccountSignIn}
        onRetry={() => bootstrap()}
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
    <Suspense fallback={<StateScreen title="正在加载后台工作台" description="应用外壳与业务模块将按需拉取，请稍候。" loading />}>
      <AppShell
        busy={busy}
        cloudUser={cloudUser}
        error={error}
        onRefresh={handleRefresh}
        onSignOut={handleSignOut}
        onSwitchTenant={handleSwitchTenant}
        session={session}
        templates={templates}
        userLabel={userLabel}
        workspace={workspace}
      />
    </Suspense>
  );
}

function OnboardingScreen({ busy, error, templates, onSubmit, onBack, cloudUser }) {
  const [form, setForm] = useState({
    tenantName: '',
    farmName: '',
    displayName: '',
    speciesCode: templates[0]?.speciesCode || '',
  });
  const templatesAvailable = templates.length > 0;

  useEffect(() => {
    setForm((current) => {
      const nextSpeciesCode = templates.some((item) => item.speciesCode === current.speciesCode)
        ? current.speciesCode
        : (templates[0]?.speciesCode || '');
      if (current.speciesCode === nextSpeciesCode) {
        return current;
      }
      return {
        ...current,
        speciesCode: nextSpeciesCode,
      };
    });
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
          {templatesAvailable ? (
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
          ) : (
            <div className="org-inline-empty">当前环境还没有可用物种模板，请先检查模板初始化链路后再创建首个租户。</div>
          )}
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
            <button type="button" className="primary-btn" onClick={() => onSubmit(form)} disabled={busy || !form.tenantName || !form.farmName || !form.speciesCode}>
              {busy ? <LoaderCircle size={16} className="spin" /> : <BadgeCheck size={16} />}
              完成初始化
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


function LoginScreen({ title, description, busy, error, onSubmit, onRetry }) {
  const [form, setForm] = useState({ account: '', password: '' });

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
        <div className="auth-form-card">
          <label className="field-block">
            <span>用户名或邮箱</span>
            <input
              value={form.account}
              onChange={(event) => setForm((current) => ({ ...current, account: event.target.value }))}
              placeholder="请输入已开通的账号或邮箱"
              disabled={busy}
            />
          </label>
          <label className="field-block">
            <span>密码</span>
            <input
              type="password"
              value={form.password}
              onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
              placeholder="请输入登录密码"
              disabled={busy}
            />
          </label>
          <div className="auth-actions">
            {onRetry ? (
              <button type="button" className="secondary-btn" onClick={onRetry} disabled={busy}>
                <RefreshCcw size={16} />
                重新检测会话
              </button>
            ) : null}
            <button
              type="button"
              className="primary-btn"
              onClick={() => onSubmit?.(form)}
              disabled={busy || !form.account || !form.password}
            >
              {busy ? <LoaderCircle size={16} className="spin" /> : <ShieldCheck size={16} />}
              登录后台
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
          {actionLabel ? (
            <button type="button" className="primary-btn full" onClick={onAction} disabled={loading}>
              {loading ? <LoaderCircle size={16} className="spin" /> : <ShieldCheck size={16} />}
              {actionLabel}
            </button>
          ) : (
            <div className="auth-loading-copy">
              {loading ? <LoaderCircle size={18} className="spin" /> : <ShieldCheck size={18} />}
              <span>{loading ? '处理中，请稍候…' : '状态已就绪'}</span>
            </div>
          )}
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

function getUserLabel(cloudUser, session) {
  return cloudUser?.email
    || cloudUser?.phone
    || cloudUser?.username
    || cloudUser?.user_metadata?.name
    || cloudUser?.user_metadata?.nickname
    || session?.userProfile?.displayName
    || session?.principalId
    || '未命名用户';
}

export default App;
