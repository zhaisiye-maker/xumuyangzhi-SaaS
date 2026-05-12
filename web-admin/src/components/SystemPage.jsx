import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BellRing,
  Crown,
  LoaderCircle,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  getMonitorOverview,
  getPlatformGovernance,
  getPlatformOverview,
  getPlatformTenantAuditLogs,
  getSystemStatus,
  listMessageDeliveryLogs,
  listMetricRecords,
  listTenantAuditLogs,
} from '../services/api';
import SystemRuntimeFooter from './SystemRuntimeFooter';

const EMPTY_MONITOR_OVERVIEW = {
  summary: { activeUnitCount: 0, quantityTotal: 0, openAlertCount: 0 },
  units: [],
  latestMetrics: [],
};

const EMPTY_SYSTEM_STATUS = {
  scope: { tenantId: '', role: '', accessMode: '' },
  scheduler: { latestRunAll: null, jobs: [] },
  probes: [],
};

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

function formatActor(item = {}) {
  return item.actor?.displayName || item.actor?.principalId || item.actor?.openid || '系统';
}

function formatTarget(item = {}) {
  const target = item.target || {};
  return target.displayName || target.identityId || target.openid || '未标注目标成员';
}

function formatMetricValue(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return value || '—';
  }
  return numericValue.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
}

function formatDeliveryStatus(status = '') {
  const code = String(status || '').trim().toUpperCase();
  if (code === 'SUCCESS') {
    return 'SUCCESS / 成功';
  }
  if (code === 'FAILED') {
    return 'FAILED / 失败';
  }
  if (code === 'SKIPPED') {
    return 'SKIPPED / 跳过';
  }
  return code || '未标注';
}

function formatProbeStatus(status = '') {
  const code = String(status || '').trim().toUpperCase();
  if (code === 'HEALTHY') {
    return 'HEALTHY / 正常';
  }
  if (code === 'WARNING') {
    return 'WARNING / 关注';
  }
  if (code === 'STALE') {
    return 'STALE / 陈旧';
  }
  if (code === 'MISSING') {
    return 'MISSING / 暂无记录';
  }
  return code || '未标注';
}

function formatSchedulerStatus(status = '') {
  const code = String(status || '').trim().toUpperCase();
  if (code === 'SUCCESS') {
    return 'SUCCESS / 成功';
  }
  if (code === 'FAILED') {
    return 'FAILED / 失败';
  }
  if (code === 'MISSING') {
    return 'MISSING / 暂无执行';
  }
  return code || '未标注';
}

function formatDuration(value) {
  const durationMs = Number(value);
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return '—';
  }
  if (durationMs < 1000) {
    return `${durationMs} ms`;
  }
  const seconds = durationMs / 1000;
  return `${seconds >= 10 ? seconds.toFixed(0) : seconds.toFixed(1)} s`;
}

function summarizeProbeStatus(items = []) {
  return items.reduce((result, item) => {
    const status = String(item.status || '').trim().toUpperCase();
    if (status === 'HEALTHY') {
      result.healthy += 1;
    } else if (status === 'WARNING') {
      result.warning += 1;
    } else if (status === 'STALE') {
      result.stale += 1;
    } else if (status === 'MISSING') {
      result.missing += 1;
    }
    return result;
  }, {
    healthy: 0,
    warning: 0,
    stale: 0,
    missing: 0,
  });
}

function buildSchedulerOverviewText(latestRunAll) {
  if (!latestRunAll) {
    return '当前还没有最近一轮 runAll 批执行摘要。';
  }
  return `最近一轮批执行 ${formatDateTime(latestRunAll.finishedAt)}；共 ${latestRunAll.jobCount || 0} 个 job，失败 ${latestRunAll.failureCount || 0} 个。`;
}

function decorateMetricRecord(item = {}, unitMap = {}) {
  const unit = unitMap[item.unitId] || {};
  return {
    ...item,
    unitName: unit.unitName || unit.unitCode || item.unitId || '未绑定单元',
    stageCode: item.stageCode || unit.stageCode || '未分阶段',
    healthStatus: unit.healthStatus || 'NORMAL',
    timeText: formatDateTime(item.ts || item.createdAt),
  };
}

function buildMetricCards({
  platformMode,
  workspace,
  overview,
  governance,
  runtimeSummary,
  hasRuntimeAccess,
  hasDeliveryLogAccess,
  deliveryLogs,
}) {
  if (platformMode) {
    return [
      { label: '平台租户', value: String(overview?.overview?.totalTenants || 0), delta: '真实平台总览' },
      { label: '风险租户', value: String(governance?.overview?.riskyTenantCount || 0), delta: '权限治理关注对象' },
      {
        label: '附带租户活跃单元',
        value: hasRuntimeAccess ? String(runtimeSummary.activeUnitCount || 0) : '—',
        delta: hasRuntimeAccess ? '来自 getMonitorOverview' : '当前上下文未接通租户运行态读取',
      },
      {
        label: '最近投递日志',
        value: hasDeliveryLogAccess ? String((deliveryLogs || []).length) : '—',
        delta: hasDeliveryLogAccess ? '最近消息推送回执' : '当前角色无日志读取权限',
      },
    ];
  }

  const alertSummary = workspace?.alertSummary || {};
  const tasks = workspace?.tasks || [];
  return [
    { label: '活跃单元', value: String(runtimeSummary.activeUnitCount || 0), delta: hasRuntimeAccess ? '只读运行态摘要' : '当前上下文未接通' },
    { label: '在养数量', value: Number(runtimeSummary.quantityTotal || 0).toLocaleString('zh-CN'), delta: '当前租户存栏总量' },
    { label: '开放预警', value: String(runtimeSummary.openAlertCount || alertSummary.openCount || 0), delta: `高风险 ${alertSummary.highCount || 0} 条` },
    { label: '待办任务', value: String(tasks.length), delta: `最近指标 ${(runtimeSummary.activeUnitCount || 0) ? '已接通' : '待录入'}` },
  ];
}

function buildConnectionRows({
  platformMode,
  session,
  workspace,
  overview,
  governance,
  auditItems,
  auditTenantName,
  runtimeSummary,
  metricRecords,
  hasRuntimeAccess,
  hasAuditAccess,
  hasDeliveryLogAccess,
  deliveryLogs,
  systemStatus,
}) {
  const tenant = workspace?.tenantProfile?.tenant || {};
  const tenantSummary = workspace?.tenantProfile?.summary || {};
  const alertSummary = workspace?.alertSummary || {};
  const latestProfit = workspace?.profitOverview?.latest || {};
  const latestMetric = metricRecords[0] || null;
  const latestDelivery = deliveryLogs[0] || null;
  const probeItems = systemStatus?.probes || [];
  const schedulerJobs = systemStatus?.scheduler?.jobs || [];
  const latestRunAll = systemStatus?.scheduler?.latestRunAll || null;
  const probeSummary = summarizeProbeStatus(probeItems);
  const latestSchedulerJob = schedulerJobs.find((item) => item.finishedAt) || null;

  return [
    {
      capability: '会话与主身份',
      source: 'bff.getSession',
      status: '已接通',
      detail: `principalId ${session?.principalId || '未获取'}；currentTenantId ${session?.currentTenantId || '未附带'}`,
    },
    {
      capability: '租户业务摘要',
      source: 'getTenantProfile / getAlertSummary / listMyTasks / getProfitOverview',
      status: workspace?.tenantProfile ? '已接通' : '未附带租户',
      detail: workspace?.tenantProfile
        ? `${tenant.tenantName || tenant.tenantCode || tenant._id || '当前租户'}：场区 ${tenantSummary.farmCount || 0}，单元 ${tenantSummary.unitCount || 0}，开放预警 ${alertSummary.openCount || 0}`
        : '当前会话没有附带租户上下文，因此不展示租户业务摘要。',
    },
    {
      capability: '只读运行态摘要',
      source: 'getMonitorOverview',
      status: hasRuntimeAccess ? '已接通' : '当前上下文不可读',
      detail: hasRuntimeAccess
        ? `活跃单元 ${runtimeSummary.activeUnitCount || 0}；在养数量 ${Number(runtimeSummary.quantityTotal || 0).toLocaleString('zh-CN')}；开放预警 ${runtimeSummary.openAlertCount || 0}`
        : '当前上下文没有租户读权限，因此不请求运行态摘要接口。',
    },
    {
      capability: '最近指标记录',
      source: 'listMetricRecords',
      status: hasRuntimeAccess ? (metricRecords.length ? '已接通' : '已接通（当前无记录）') : '当前上下文不可读',
      detail: hasRuntimeAccess
        ? latestMetric
          ? `最近 8 条内最新记录时间 ${latestMetric.timeText}；指标 ${latestMetric.indicatorCode || '未命名'}；值 ${formatMetricValue(latestMetric.value)}`
          : '运行态指标链路已接通，但当前租户还没有最近录数。'
        : '当前没有租户级指标读取权限，不展示运行态指标表。',
    },
    {
      capability: '平台治理总览',
      source: 'getPlatformOverview / getPlatformGovernance',
      status: platformMode ? '已接通' : '当前账号无平台权限',
      detail: platformMode
        ? `租户 ${overview?.overview?.totalTenants || 0} 个；风险租户 ${governance?.overview?.riskyTenantCount || 0} 个；无 OWNER 租户 ${governance?.overview?.ownerlessTenantCount || 0} 个`
        : '只有平台账号才会读取跨租户治理摘要。',
    },
    {
      capability: '成员审计链路',
      source: platformMode ? 'getPlatformTenantAuditLogs' : 'listTenantAuditLogs',
      status: hasAuditAccess
        ? (auditItems.length ? '已接通' : '已接通（当前无记录）')
        : (platformMode ? '未附带租户上下文' : '当前角色无审计读取权限'),
      detail: hasAuditAccess
        ? auditTenantName
          ? `${auditTenantName} 最近 ${auditItems.length} 条审计记录；最新时间 ${formatDateTime(auditItems[0]?.createdAt)}`
          : '当前没有可展示的成员审计记录。'
        : '系统页会按当前角色自动收敛，不再让无权限角色误触发审计接口。',
    },
    {
      capability: '消息投递日志',
      source: 'listMessageDeliveryLogs',
      status: hasDeliveryLogAccess
        ? (deliveryLogs.length ? '已接通' : '已接通（当前无记录）')
        : '当前角色无日志读取权限',
      detail: hasDeliveryLogAccess
        ? latestDelivery
          ? `${latestDelivery.eventType || '未标注事件'} / ${latestDelivery.channel || '未标注渠道'} / ${formatDeliveryStatus(latestDelivery.status)}；最近时间 ${formatDateTime(latestDelivery.createdAt || latestDelivery.deliveredAt)}`
          : '消息投递日志接口已接通，但当前租户还没有最近回执。'
        : '仅 OWNER / MANAGER 可查看投递回执，TECHNICIAN 角色将显示空态说明。',
    },
    {
      capability: '利润与经营判断',
      source: 'getProfitOverview / reporting',
      status: latestProfit?.snapshotDate ? '已接通' : '已接通（当前无快照）',
      detail: latestProfit?.snapshotDate
        ? `最近利润快照 ${latestProfit.snapshotDate}；预计利润 ${Number(latestProfit.estimatedProfit || 0).toLocaleString('zh-CN')} 元`
        : '利润链路已经接通，但当前租户还没有最新快照可展示。',
    },
    {
      capability: '关键数据新鲜度探针',
      source: 'getSystemStatus',
      status: probeItems.length
        ? (probeSummary.warning || probeSummary.stale
          ? `已接通（${probeSummary.warning + probeSummary.stale} 项待关注）`
          : '已接通')
        : '已接通（当前无记录）',
      detail: probeItems.length
        ? `${probeItems[0].label} 最近 ${probeItems[0].freshnessText || '暂无记录'}；正常 ${probeSummary.healthy} 项，缺记录 ${probeSummary.missing} 项。`
        : '当前还没有可用于判断新鲜度的运行数据。',
    },
    {
      capability: '调度任务最近执行结果',
      source: 'getSystemStatus / scheduler_job_runs',
      status: latestSchedulerJob ? '已接通' : '已接通（当前无执行记录）',
      detail: latestRunAll
        ? buildSchedulerOverviewText(latestRunAll)
        : latestSchedulerJob
          ? `${latestSchedulerJob.label} 最近 ${formatDateTime(latestSchedulerJob.finishedAt)}；${formatSchedulerStatus(latestSchedulerJob.status)}`
          : '当前还没有最近一次调度执行摘要。',
    },
    {
      capability: '云函数运行健康探针',
      source: '未提供实例级只读接口',
      status: '仍未接通实例级探测',
      detail: '本轮已补调度摘要与关键集合新鲜度探针，但仍未提供函数实例健康 / CLS / APM 级实时监控。',
    },
  ];
}

export default function SystemPage({ session, workspace, busy = false, onRefresh }) {
  const platformMode = !!session?.platformAccess?.enabled;
  const attachedTenantId = session?.currentTenantId || '';
  const attachedTenantName = workspace?.tenantProfile?.tenant?.tenantName || attachedTenantId || '未附带';
  const currentRole = String(session?.currentMembership?.role || '').trim().toUpperCase();
  const hasRuntimeAccess = !!attachedTenantId && (platformMode || ['OWNER', 'MANAGER', 'TECHNICIAN'].includes(currentRole));
  const hasAuditAccess = platformMode ? !!attachedTenantId : !!attachedTenantId && ['OWNER', 'MANAGER'].includes(currentRole);
  const hasDeliveryLogAccess = platformMode ? !!attachedTenantId : !!attachedTenantId && ['OWNER', 'MANAGER'].includes(currentRole);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [overview, setOverview] = useState(null);
  const [governance, setGovernance] = useState(null);
  const [auditItems, setAuditItems] = useState([]);
  const [auditTenantName, setAuditTenantName] = useState('');
  const [monitorOverview, setMonitorOverview] = useState(EMPTY_MONITOR_OVERVIEW);
  const [metricRecords, setMetricRecords] = useState([]);
  const [deliveryLogs, setDeliveryLogs] = useState([]);
  const [systemStatus, setSystemStatus] = useState(EMPTY_SYSTEM_STATUS);

  async function loadSystemView() {
    setLoading(true);
    setError('');
    try {
      const runtimeOverviewPromise = hasRuntimeAccess
        ? getMonitorOverview({ tenantId: attachedTenantId })
        : Promise.resolve(EMPTY_MONITOR_OVERVIEW);
      const metricRecordsPromise = hasRuntimeAccess
        ? listMetricRecords({ tenantId: attachedTenantId, limit: 8 })
        : Promise.resolve({ items: [] });
      const deliveryLogsPromise = hasDeliveryLogAccess
        ? listMessageDeliveryLogs({ tenantId: attachedTenantId, limit: 8 })
        : Promise.resolve({ items: [] });
      const systemStatusPromise = (platformMode || attachedTenantId)
        ? getSystemStatus(attachedTenantId ? { tenantId: attachedTenantId } : {})
        : Promise.resolve(EMPTY_SYSTEM_STATUS);

      if (platformMode) {
        const [overviewResult, governanceResult, auditResult, runtimeResult, metricResult, deliveryResult, systemStatusResult] = await Promise.all([
          getPlatformOverview(),
          getPlatformGovernance(),
          hasAuditAccess
            ? getPlatformTenantAuditLogs({ tenantId: attachedTenantId, limit: 10 })
            : Promise.resolve(null),
          runtimeOverviewPromise,
          metricRecordsPromise,
          deliveryLogsPromise,
          systemStatusPromise,
        ]);

        setOverview(overviewResult);
        setGovernance(governanceResult);
        setAuditItems(auditResult?.items || []);
        setAuditTenantName(auditResult?.tenant?.tenantName || attachedTenantName);
        setMonitorOverview({
          summary: runtimeResult?.summary || EMPTY_MONITOR_OVERVIEW.summary,
          units: runtimeResult?.units || [],
          latestMetrics: runtimeResult?.latestMetrics || [],
        });
        setMetricRecords(metricResult?.items || []);
        setDeliveryLogs(deliveryResult?.items || []);
        setSystemStatus(systemStatusResult || EMPTY_SYSTEM_STATUS);
        return;
      }

      const [auditResult, runtimeResult, metricResult, deliveryResult, systemStatusResult] = await Promise.all([
        hasAuditAccess
          ? listTenantAuditLogs({ tenantId: attachedTenantId, limit: 10 })
          : Promise.resolve({ items: [] }),
        runtimeOverviewPromise,
        metricRecordsPromise,
        deliveryLogsPromise,
        systemStatusPromise,
      ]);

      setOverview(null);
      setGovernance(null);
      setAuditItems(auditResult?.items || []);
      setAuditTenantName(attachedTenantName);
      setMonitorOverview({
        summary: runtimeResult?.summary || EMPTY_MONITOR_OVERVIEW.summary,
        units: runtimeResult?.units || [],
        latestMetrics: runtimeResult?.latestMetrics || [],
      });
      setMetricRecords(metricResult?.items || []);
      setDeliveryLogs(deliveryResult?.items || []);
      setSystemStatus(systemStatusResult || EMPTY_SYSTEM_STATUS);
    } catch (nextError) {
      setError(nextError.message || '系统页读取失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSystemView();
  }, [platformMode, attachedTenantId, attachedTenantName, hasRuntimeAccess, hasAuditAccess, hasDeliveryLogAccess]);

  const runtimeSummary = monitorOverview.summary || EMPTY_MONITOR_OVERVIEW.summary;
  const schedulerJobs = systemStatus?.scheduler?.jobs || [];
  const latestRunAll = systemStatus?.scheduler?.latestRunAll || null;
  const probeItems = systemStatus?.probes || [];
  const probeSummary = useMemo(() => summarizeProbeStatus(probeItems), [probeItems]);
  const runtimeUnitMap = useMemo(() => (monitorOverview.units || []).reduce((result, item) => {
    result[item._id] = item;
    return result;
  }, {}), [monitorOverview.units]);
  const recentMetrics = useMemo(() => {
    const sourceItems = metricRecords.length ? metricRecords : (monitorOverview.latestMetrics || []);
    return sourceItems.map((item) => decorateMetricRecord(item, runtimeUnitMap));
  }, [metricRecords, monitorOverview.latestMetrics, runtimeUnitMap]);

  const metricCards = useMemo(() => buildMetricCards({
    platformMode,
    workspace,
    overview,
    governance,
    runtimeSummary,
    hasRuntimeAccess,
    hasDeliveryLogAccess,
    deliveryLogs,
  }), [platformMode, workspace, overview, governance, runtimeSummary, hasRuntimeAccess, hasDeliveryLogAccess, deliveryLogs]);

  const connectionRows = useMemo(() => buildConnectionRows({
    platformMode,
    session,
    workspace,
    overview,
    governance,
    auditItems,
    auditTenantName,
    runtimeSummary,
    metricRecords: recentMetrics,
    hasRuntimeAccess,
    hasAuditAccess,
    hasDeliveryLogAccess,
    deliveryLogs,
    systemStatus,
  }), [
    platformMode,
    session,
    workspace,
    overview,
    governance,
    auditItems,
    auditTenantName,
    runtimeSummary,
    recentMetrics,
    hasRuntimeAccess,
    hasAuditAccess,
    hasDeliveryLogAccess,
    deliveryLogs,
    systemStatus,
  ]);

  return (
    <div className="page-wrap">
      <section className="hero-panel">
        <div className="hero-copy">
          <p className="eyebrow">SYSTEM CONNECTIVITY & READONLY RUNTIME</p>
          <div className="title-row">
            <span className="hero-icon"><Wrench size={24} strokeWidth={1.8} /></span>
            <h3>系统页已升级为真实接线 + 运行摘要页</h3>
          </div>
          <p className="hero-description">
            当前页优先展示真实会话、真实治理链路、真实租户运行态摘要，以及新增接通的调度执行摘要与关键数据新鲜度探针。
            {platformMode
              ? ' 你正在以平台账号查看跨租户治理状态，并在附带租户上下文下读取可见的只读系统摘要。'
              : ' 你正在以租户工作台视角查看当前企业的运行摘要；页面会根据当前角色自动收敛可读接口。'}
          </p>
          <div className="hero-actions">
            <button
              type="button"
              className="primary-btn"
              disabled={loading || busy}
              onClick={() => {
                void Promise.allSettled([
                  loadSystemView(),
                  typeof onRefresh === 'function' ? onRefresh() : Promise.resolve(),
                ]);
              }}
            >
              {loading ? <LoaderCircle size={16} className="spin" /> : <RefreshCcw size={16} />}
              刷新系统页
            </button>
          </div>
        </div>

        <div className="hero-side">
          <div className="hero-side-card angle-top">
            <span>当前模式</span>
            <strong>{platformMode ? '平台系统视角' : '租户系统视角'}</strong>
            <small>{platformMode ? (session?.platformAccess?.role || 'VIEWER') : (session?.currentMembership?.role || 'TECHNICIAN')}</small>
          </div>
          <div className="hero-side-card angle-bottom">
            <span>当前上下文</span>
            <strong>{attachedTenantName}</strong>
            <small>{hasRuntimeAccess ? '运行摘要已按当前角色接通' : '当前角色只展示可读能力，不再误触发受限接口'}</small>
          </div>
        </div>
      </section>

      {error ? (
        <section className="toast-error panel-card">
          <strong>系统页读取失败</strong>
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
              <p className="panel-label">SYSTEM CONNECTION MATRIX</p>
              <h4>真实接线清单</h4>
              <p className="table-subcopy">把已经真实接通的只读链路、调度摘要和仍未提供实例级探针的边界分开展示，避免继续误导评审和联调交接。</p>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>能力</th>
                  <th>来源</th>
                  <th>状态</th>
                  <th>说明</th>
                </tr>
              </thead>
              <tbody>
                {connectionRows.map((item) => (
                  <tr key={item.capability}>
                    <td>{item.capability}</td>
                    <td>{item.source}</td>
                    <td>{item.status}</td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <aside className="panel-card ops-panel-stack">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">RECENT AUDIT TRAIL</p>
              <h4>{auditTenantName || '当前上下文'}最近审计</h4>
            </div>
            <ShieldAlert size={18} strokeWidth={1.8} />
          </div>
          <div className="ops-callout muted">
            <BellRing size={16} />
            <p>{platformMode ? '平台模式下优先展示附带租户的权限审计，帮助核对总台到租户的下钻链路。' : '租户模式下会按角色自动判断是否允许读取成员治理审计。'}</p>
          </div>
          {hasAuditAccess ? (
            auditItems.length ? (
              <div className="org-audit-list platform-audit-list">
                {auditItems.map((item) => (
                  <div key={item._id}>
                    <strong>{item.summary || item.action || '未命名操作'}</strong>
                    <span className="platform-audit-meta">{formatActor(item)} · {formatDateTime(item.createdAt)}</span>
                    <span className="platform-audit-detail">目标成员：{formatTarget(item)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="org-inline-empty">当前还没有可展示的权限审计记录。</div>
            )
          ) : (
            <div className="org-inline-empty">当前角色没有成员审计读取权限，系统页仅保留接线状态说明。</div>
          )}
        </aside>
      </section>

      <section className="ops-content-grid">
        <article className="panel-card ops-panel-stack span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">RUNTIME SIGNALS</p>
              <h4>最近运行态指标</h4>
              <p className="table-subcopy">这里展示的是 `listMetricRecords` 读取到的最近指标，而不是伪造的系统探针状态。</p>
            </div>
          </div>
          <div className="ops-callout muted">
            <Activity size={16} />
            <p>{hasRuntimeAccess ? `当前上下文已接通租户运行态读取：活跃单元 ${runtimeSummary.activeUnitCount || 0}，开放预警 ${runtimeSummary.openAlertCount || 0}。` : '当前上下文没有租户运行态读权限，因此这里只展示空态说明。'}</p>
          </div>
          {hasRuntimeAccess ? (
            recentMetrics.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>单元</th>
                      <th>指标</th>
                      <th>值</th>
                      <th>来源</th>
                      <th>阶段 / 健康</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentMetrics.map((item) => (
                      <tr key={item._id || `${item.unitId}-${item.indicatorCode}-${item.ts}`}>
                        <td>{item.timeText}</td>
                        <td>{item.unitName}</td>
                        <td>{item.speciesCode || '未标注物种'} · {item.indicatorCode || '未命名指标'}</td>
                        <td>{formatMetricValue(item.value)}</td>
                        <td>{item.source || 'manual'}</td>
                        <td>{item.stageCode} / {item.healthStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="org-inline-empty">运行态指标链路已接通，但当前租户还没有最近录数。</div>
            )
          ) : (
            <div className="org-inline-empty">当前上下文没有租户运行态读权限，系统页不会再主动请求受限的监测接口。</div>
          )}
        </article>

        <aside className="panel-card ops-panel-stack">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">DELIVERY RECEIPTS</p>
              <h4>最近消息投递</h4>
            </div>
            <BellRing size={18} strokeWidth={1.8} />
          </div>
          <div className="ops-callout muted">
            <ShieldCheck size={16} />
            <p>{hasDeliveryLogAccess ? '当前展示的是真实消息投递回执，可用于核对通知链路是否有成功、失败或跳过。' : '消息投递日志默认仅对 OWNER / MANAGER 开放，当前角色看到的是权限友好的空态说明。'}</p>
          </div>
          {hasDeliveryLogAccess ? (
            deliveryLogs.length ? (
              <div className="org-audit-list platform-audit-list">
                {deliveryLogs.map((item) => (
                  <div key={item._id}>
                    <strong>{item.eventType || '未标注事件'} · {item.channel || '未标注渠道'}</strong>
                    <span className="platform-audit-meta">{formatDeliveryStatus(item.status)} · {formatDateTime(item.createdAt || item.deliveredAt)}</span>
                    <span className="platform-audit-detail">接收角色：{item.receiverRole || '未标注'} · 接收人：{item.receiverOpenid || '未标注'}</span>
                    {item.errorMessage ? <span className="platform-audit-detail">说明：{item.errorMessage}</span> : null}
                  </div>
                ))}
              </div>
            ) : (
              <div className="org-inline-empty">消息投递日志接口已接通，但当前租户还没有最近回执。</div>
            )
          ) : (
            <div className="org-inline-empty">当前角色没有消息投递日志读取权限。</div>
          )}
        </aside>
      </section>

      <section className="ops-content-grid">
        <article className="panel-card ops-panel-stack span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">SCHEDULER SUMMARY</p>
              <h4>最近调度执行摘要</h4>
              <p className="table-subcopy">这里读取的是持久化后的 `scheduler_job_runs` 摘要，而不是前端静态声明的任务列表。</p>
            </div>
          </div>
          <div className="ops-callout muted">
            <RefreshCcw size={16} />
            <p>{buildSchedulerOverviewText(latestRunAll)}</p>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>任务</th>
                  <th>状态</th>
                  <th>最近完成</th>
                  <th>耗时</th>
                  <th>摘要</th>
                </tr>
              </thead>
              <tbody>
                {schedulerJobs.map((item) => (
                  <tr key={item.jobName}>
                    <td>{item.label}</td>
                    <td>{formatSchedulerStatus(item.status)}</td>
                    <td>{formatDateTime(item.finishedAt)}</td>
                    <td>{formatDuration(item.durationMs)}</td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <aside className="panel-card ops-panel-stack">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">DATA FRESHNESS</p>
              <h4>关键数据新鲜度</h4>
            </div>
            <Activity size={18} strokeWidth={1.8} />
          </div>
          <div className="ops-callout muted">
            <ShieldCheck size={16} />
            <p>{probeItems.length ? `当前共读取 ${probeItems.length} 个探针：正常 ${probeSummary.healthy}，关注 ${probeSummary.warning}，陈旧 ${probeSummary.stale}，缺记录 ${probeSummary.missing}。` : '当前还没有可展示的新鲜度探针结果。'}</p>
          </div>
          {probeItems.length ? (
            <div className="org-audit-list platform-audit-list">
              {probeItems.map((item) => (
                <div key={item.key}>
                  <strong>{item.label} · {formatProbeStatus(item.status)}</strong>
                  <span className="platform-audit-meta">{item.source} · 最近 {item.freshnessText || '暂无记录'}</span>
                  <span className="platform-audit-detail">{item.detail}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="org-inline-empty">当前系统状态接口已接通，但还没有足够的新鲜度记录可展示。</div>
          )}
        </aside>
      </section>

      <section className="feature-grid">
        <article className="feature-card">
          <div className="feature-heading">
            <span className="orbital-icon"><ShieldCheck size={18} strokeWidth={1.8} /></span>
            <h4>只读运行态已接通</h4>
          </div>
          <p>系统页现在直接读取 `getMonitorOverview / listMetricRecords / listMessageDeliveryLogs / getSystemStatus`，不再只停留在“说明这里还没做”的文案层。</p>
        </article>
        <article className="feature-card feature-2">
          <div className="feature-heading">
            <span className="orbital-icon"><Activity size={18} strokeWidth={1.8} /></span>
            <h4>调度与探针摘要</h4>
          </div>
          <p>当前页已能读取最近调度执行摘要与关键数据集合新鲜度，不再只能声明“有这些 job”，而是能说明它们最近有没有真正跑出结果。</p>
        </article>
        <article className="feature-card feature-3">
          <div className="feature-heading">
            <span className="orbital-icon"><Crown size={18} strokeWidth={1.8} /></span>
            <h4>后续可扩方向</h4>
          </div>
          <p>如果后面继续推进，可再补云函数实例健康、CLS / APM 日志与环境级探针，把这页从“系统运行摘要页”继续升级到真正的运维观测页。</p>
        </article>
      </section>

      <SystemRuntimeFooter />
    </div>
  );
}
