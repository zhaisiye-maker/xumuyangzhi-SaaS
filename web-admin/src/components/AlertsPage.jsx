import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  LoaderCircle,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { createAlert, getAlertSummary, listAlertRules, listAlerts, listUnits, updateAlertStatus } from '../services/api';

const STATUS_OPTIONS = [
  { value: 'OPEN', label: '待处理' },
  { value: 'CLOSED', label: '已闭环' },
  { value: 'ALL', label: '全部状态' },
];

const SEVERITY_OPTIONS = [
  { value: 'ALL', label: '全部等级' },
  { value: 'HIGH', label: '高风险' },
  { value: 'MEDIUM', label: '中风险' },
  { value: 'LOW', label: '低风险' },
];

const SOURCE_OPTIONS = [
  { value: 'ALL', label: '全部来源' },
  { value: 'rule', label: '规则触发' },
  { value: 'manual', label: '人工创建' },
  { value: 'market', label: '行情联动' },
];

const NOTIFY_ROLE_OPTIONS = [
  { value: 'OWNER', label: 'OWNER' },
  { value: 'MANAGER', label: 'MANAGER' },
  { value: 'TECHNICIAN', label: 'TECHNICIAN' },
];

const DEFAULT_NOTIFY_ROLES = ['OWNER', 'MANAGER', 'TECHNICIAN'];
const CREATE_SEVERITY_OPTIONS = SEVERITY_OPTIONS.filter((item) => item.value !== 'ALL');
const AlertsManualCreatePanel = lazy(() => import('./AlertsManualCreatePanel'));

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

function formatSeverityLabel(severity) {
  if (severity === 'HIGH') {
    return '高风险';
  }
  if (severity === 'MEDIUM') {
    return '中风险';
  }
  if (severity === 'LOW') {
    return '低风险';
  }
  return severity || '未知等级';
}

function formatStatusLabel(status) {
  return status === 'CLOSED' ? '已闭环' : '待处理';
}

function formatTriggerSourceLabel(source = '') {
  if (source === 'manual') {
    return '人工录数';
  }
  if (source === 'device') {
    return '设备同步';
  }
  if (source === 'inspection') {
    return '巡检补录';
  }
  return source || '未标注触发来源';
}

function formatSourceLabel(source = '', metricSource = '') {
  if (source === 'manual') {
    return '人工创建';
  }
  if (source === 'rule') {
    return metricSource ? `规则触发 · ${formatTriggerSourceLabel(metricSource)}` : '规则触发';
  }
  if (source === 'market') {
    return '行情联动';
  }
  if (!source) {
    return '未标注来源';
  }
  return source;
}

function formatNotifyRole(role = '') {
  const normalized = String(role || '').trim().toUpperCase();
  if (normalized === 'OWNER') {
    return 'OWNER';
  }
  if (normalized === 'MANAGER') {
    return 'MANAGER';
  }
  if (normalized === 'TECHNICIAN') {
    return 'TECHNICIAN';
  }
  return normalized || '系统分派';
}

function formatNotifyRoles(roles = []) {
  const normalized = Array.from(new Set((roles || []).map((item) => formatNotifyRole(item)).filter(Boolean)));
  if (!normalized.length) {
    return '系统按等级分派';
  }
  return normalized.join(' / ');
}

function getSeverityTone(severity) {
  if (severity === 'HIGH') {
    return 'danger';
  }
  if (severity === 'MEDIUM') {
    return 'warn';
  }
  return 'muted';
}

function resolveSpeciesLabel(speciesCode = '', templates = []) {
  const target = templates.find((item) => item.speciesCode === speciesCode);
  return target?.displayName || speciesCode || '未标注物种';
}

function buildEmptySummary() {
  return {
    openCount: 0,
    highCount: 0,
    closedCount: 0,
    manualCount: 0,
    ruleCount: 0,
  };
}

function createDraft(farms = []) {
  return {
    farmId: farms[0]?._id || '',
    unitId: '',
    title: '',
    message: '',
    severity: 'MEDIUM',
    suggestion: '',
    notifyRoles: [...DEFAULT_NOTIFY_ROLES],
  };
}

function decorateAlert(item = {}, farmMap = {}, unitMap = {}, templates = [], ruleMap = {}) {
  const notifyRoles = Array.isArray(item.notifyRoles) ? item.notifyRoles : [];
  const matchedRule = item.ruleId ? (ruleMap[item.ruleId] || {}) : {};
  return {
    ...item,
    farmName: farmMap[item.farmId]?.farmName || item.farmId || '未绑定场区',
    unitName: unitMap[item.unitId]?.unitName || unitMap[item.unitId]?.unitCode || item.unitId || '未绑定单元',
    speciesLabel: resolveSpeciesLabel(item.speciesCode, templates),
    severityLabel: formatSeverityLabel(item.severity),
    statusLabel: formatStatusLabel(item.status),
    sourceLabel: formatSourceLabel(item.source, item.metricSource),
    latestMetricText: item.latestMetricValue === 0 || item.latestMetricValue
      ? `${item.latestMetricValue}`
      : '—',
    timeText: formatDateTime(item.latestMetricAt || item.updatedAt || item.createdAt),
    latestActionText: item.latestActionNote || '尚未记录人工处置',
    notifyRolesText: formatNotifyRoles(notifyRoles),
    ruleLabel: matchedRule.ruleName || (item.ruleId ? item.title || '规则触发' : '人工创建'),
    metricSourceLabel: item.metricSource ? formatTriggerSourceLabel(item.metricSource) : '',
  };
}

export default function AlertsPage({ session, workspace, templates = [], busy = false, onRefresh }) {
  const tenantId = session?.currentTenantId || '';
  const platformMode = !!session?.platformAccess?.enabled;
  const farms = workspace?.farms || [];
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [statusFilter, setStatusFilter] = useState('OPEN');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [ruleFilter, setRuleFilter] = useState('');
  const [summary, setSummary] = useState(buildEmptySummary());
  const [rules, setRules] = useState([]);
  const [units, setUnits] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actingId, setActingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [draft, setDraft] = useState(() => createDraft(farms));
  const farmMap = useMemo(() => farms.reduce((result, item) => {
    result[item._id] = item;
    return result;
  }, {}), [farms]);
  const unitMap = useMemo(() => units.reduce((result, item) => {
    result[item._id] = item;
    return result;
  }, {}), [units]);
  const ruleMap = useMemo(() => rules.reduce((result, item) => {
    result[item._id] = item;
    return result;
  }, {}), [rules]);
  const ruleOptions = useMemo(
    () => rules.map((item) => ({
      value: item._id,
      label: `${item.ruleName || item.ruleCode || item._id} · ${formatSeverityLabel(item.severity)}`,
    })),
    [rules],
  );

  const draftUnitOptions = useMemo(
    () => units.filter((item) => !draft.farmId || item.farmId === draft.farmId),
    [units, draft.farmId],
  );

  useEffect(() => {
    setDraft((current) => {
      const fallbackFarmId = current.farmId || selectedFarmId || farms[0]?._id || '';
      const matchedUnits = units.filter((item) => !fallbackFarmId || item.farmId === fallbackFarmId);
      const nextUnitId = matchedUnits.some((item) => item._id === current.unitId)
        ? current.unitId
        : (matchedUnits[0]?._id || '');
      if (fallbackFarmId === current.farmId && nextUnitId === current.unitId) {
        return current;
      }
      return {
        ...current,
        farmId: fallbackFarmId,
        unitId: nextUnitId,
      };
    });
  }, [units, farms, selectedFarmId]);

  async function loadAlertsData() {
    if (!tenantId) {
      setSummary(buildEmptySummary());
      setRules([]);
      setUnits([]);
      setAlerts([]);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const [summaryResult, rulesResult, unitsResult, alertsResult] = await Promise.all([
        getAlertSummary({ tenantId, farmId: selectedFarmId || undefined }),
        listAlertRules({ tenantId, farmId: selectedFarmId || undefined, limit: 100 }),
        listUnits({ tenantId, status: 'ACTIVE', limit: 200 }),
        listAlerts({
          tenantId,
          farmId: selectedFarmId || undefined,
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          severity: severityFilter === 'ALL' ? undefined : severityFilter,
          source: sourceFilter === 'ALL' ? undefined : sourceFilter,
          ruleId: ruleFilter || undefined,
          limit: 100,
        }),
      ]);

      const nextRules = rulesResult.items || [];
      const nextRuleMap = nextRules.reduce((result, item) => {
        result[item._id] = item;
        return result;
      }, {});
      const nextUnits = unitsResult.items || [];
      const nextUnitMap = nextUnits.reduce((result, item) => {
        result[item._id] = item;
        return result;
      }, {});
      setRules(nextRules);
      setRuleFilter((current) => (current && !nextRules.some((item) => item._id === current) ? '' : current));
      setUnits(nextUnits);
      setSummary({ ...buildEmptySummary(), ...(summaryResult.summary || {}) });
      setAlerts((alertsResult.items || []).map((item) => decorateAlert(item, farmMap, nextUnitMap, templates, nextRuleMap)));
    } catch (nextError) {
      setError(nextError.message || '预警中心读取失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAlertsData();
  }, [tenantId, selectedFarmId, statusFilter, severityFilter, sourceFilter, ruleFilter, templates, farms]);

  async function refreshAfterMutation(message) {
    await Promise.allSettled([
      loadAlertsData(),
      typeof onRefresh === 'function' ? onRefresh() : Promise.resolve(),
    ]);
    setSuccess(message);
  }

  function updateDraft(field, value) {
    setError('');
    setSuccess('');
    setDraft((current) => {
      if (field === 'farmId') {
        const matchedUnits = units.filter((item) => !value || item.farmId === value);
        return {
          ...current,
          farmId: value,
          unitId: matchedUnits.some((item) => item._id === current.unitId) ? current.unitId : (matchedUnits[0]?._id || ''),
        };
      }
      return {
        ...current,
        [field]: value,
      };
    });
  }

  function toggleNotifyRole(role) {
    setError('');
    setSuccess('');
    setDraft((current) => {
      const currentRoles = Array.isArray(current.notifyRoles) ? current.notifyRoles : [];
      const nextRoles = currentRoles.includes(role)
        ? currentRoles.filter((item) => item !== role)
        : currentRoles.concat(role);
      return {
        ...current,
        notifyRoles: nextRoles,
      };
    });
  }

  function handleSourceFilterChange(event) {
    const nextSource = event.target.value;
    setSourceFilter(nextSource);
    if (nextSource !== 'rule') {
      setRuleFilter('');
    }
  }

  function handleRuleFilterChange(event) {
    const nextRuleId = event.target.value;
    setRuleFilter(nextRuleId);
    if (nextRuleId && sourceFilter !== 'rule') {
      setSourceFilter('rule');
    }
  }

  async function handleCreateAlert() {
    if (!tenantId) {
      return;
    }
    if (!draft.farmId || !draft.unitId || !draft.title.trim()) {
      setError('请至少选择场区、单元并填写预警标题');
      return;
    }

    const unit = unitMap[draft.unitId] || {};
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await createAlert({
        tenantId,
        farmId: draft.farmId,
        unitId: draft.unitId,
        speciesCode: unit.speciesCode || '',
        title: draft.title.trim(),
        message: draft.message.trim(),
        severity: draft.severity,
        suggestion: draft.suggestion.trim(),
        notifyRoles: draft.notifyRoles,
        source: 'manual',
      });
      setDraft(createDraft(farms));
      await refreshAfterMutation('人工预警已创建，并已同步生成关联任务。');
    } catch (nextError) {
      setError(nextError.message || '人工预警创建失败');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleAlertStatus(item) {
    if (!item?._id) {
      return;
    }

    const nextStatus = item.status === 'CLOSED' ? 'OPEN' : 'CLOSED';
    setActingId(item._id);
    setError('');
    setSuccess('');
    try {
      await updateAlertStatus({
        alertId: item._id,
        status: nextStatus,
        note: nextStatus === 'CLOSED' ? '已在 Web 管理后台完成闭环' : '已在 Web 管理后台重新打开预警',
      });
      await refreshAfterMutation(nextStatus === 'CLOSED' ? '预警已闭环，关联任务会同步完成。' : '预警已重新打开，关联任务已恢复待处理。');
    } catch (nextError) {
      setError(nextError.message || '预警状态更新失败');
    } finally {
      setActingId('');
    }
  }

  return (
    <div className="page-wrap">
      {platformMode ? (
        <section className="drill-banner panel-card">
          <div>
            <p className="panel-label">DRILL-DOWN MODE</p>
            <h4>当前正在以平台账号下钻租户预警链路</h4>
            <p>如果当前账号并未真实加入该租户，`listAlerts / updateAlertStatus / createAlert` 会按无权访问处理。</p>
          </div>
        </section>
      ) : null}

      {error ? (
        <section className="toast-error panel-card">
          <strong>预警操作提示</strong>
          <p>{error}</p>
        </section>
      ) : null}

      {success ? (
        <section className="toast-success panel-card">
          <strong>操作已完成</strong>
          <p>{success}</p>
        </section>
      ) : null}

      <section className="metric-grid">
        <article className="metric-card">
          <span>待处理预警</span>
          <strong>{summary.openCount || 0}</strong>
          <small>当前筛选场区下的开放风险</small>
        </article>
        <article className="metric-card">
          <span>高风险预警</span>
          <strong>{summary.highCount || 0}</strong>
          <small>建议优先安排人工核查</small>
        </article>
        <article className="metric-card">
          <span>规则触发</span>
          <strong>{summary.ruleCount || 0}</strong>
          <small>来自监测规则的开放预警</small>
        </article>
        <article className="metric-card">
          <span>人工创建</span>
          <strong>{summary.manualCount || 0}</strong>
          <small>非规则来源的人工补录预警</small>
        </article>
      </section>

      <section className="ops-content-grid">
        <article className="panel-card ops-panel-stack span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">ALERT COMMAND</p>
              <h4>真实预警列表与闭环操作</h4>
              <p className="table-subcopy">当前页已接通 `listAlerts / getAlertSummary / listAlertRules / updateAlertStatus / createAlert`，关闭预警会同步闭环任务。</p>
            </div>
            <button type="button" className="text-btn" onClick={() => void loadAlertsData()} disabled={loading || busy}>
              {loading ? <LoaderCircle size={16} className="spin" /> : <RefreshCcw size={16} />}
              刷新预警
            </button>
          </div>

          <div className="ops-filter-row ops-filter-row--alerts">
            <label className="field-block">
              <span>场区范围</span>
              <select className="ops-select" value={selectedFarmId} onChange={(event) => setSelectedFarmId(event.target.value)}>
                <option value="">全部可见场区</option>
                {farms.map((farm) => (
                  <option key={farm._id} value={farm._id}>{farm.farmName || farm._id}</option>
                ))}
              </select>
            </label>
            <label className="field-block">
              <span>状态筛选</span>
              <select className="ops-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                {STATUS_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
            <label className="field-block">
              <span>等级筛选</span>
              <select className="ops-select" value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value)}>
                {SEVERITY_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
            <label className="field-block">
              <span>来源筛选</span>
              <select className="ops-select" value={sourceFilter} onChange={handleSourceFilterChange}>
                {SOURCE_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
            <label className="field-block">
              <span>规则筛选</span>
              <select className="ops-select" value={ruleFilter} onChange={handleRuleFilterChange}>
                <option value="">全部规则</option>
                {ruleOptions.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="ops-callout muted">
            <ShieldAlert size={16} />
            <p>规则筛选来自配置中心的真实启用规则；人工创建预警现在也支持自定义通知角色，不再固定写死到同一组角色。</p>
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>预警</th>
                  <th>等级</th>
                  <th>场区 / 单元</th>
                  <th>来源 / 规则</th>
                  <th>最新值</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="7" className="org-table-empty">正在读取预警列表...</td>
                  </tr>
                ) : alerts.length ? alerts.map((item) => {
                  const tone = getSeverityTone(item.severity);
                  return (
                    <tr key={item._id}>
                      <td>
                        <div className="ops-table-copy">
                          <strong>{item.title || '未命名预警'}</strong>
                          <small>{item.message || item.suggestion || '暂无补充说明'}</small>
                          <span className="ops-inline-meta">{item.speciesLabel} · {item.timeText} · 通知 {item.notifyRolesText}</span>
                        </div>
                      </td>
                      <td><span className={`ops-badge ops-badge--${tone}`}>{item.severityLabel}</span></td>
                      <td>{item.farmName} / {item.unitName}</td>
                      <td>
                        <div className="ops-table-copy">
                          <strong>{item.sourceLabel}</strong>
                          <small>{item.ruleLabel}</small>
                        </div>
                      </td>
                      <td>
                        <div className="ops-table-copy">
                          <strong>{item.latestMetricText}</strong>
                          <small>{item.metricSourceLabel || '人工补录未绑定指标值'}</small>
                        </div>
                      </td>
                      <td>
                        <div className="ops-table-copy">
                          <strong>{item.statusLabel}</strong>
                          <small>{item.latestActionText}</small>
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={item.status === 'CLOSED' ? 'secondary-btn' : 'primary-btn'}
                          onClick={() => void handleToggleAlertStatus(item)}
                          disabled={busy || actingId === item._id}
                        >
                          {actingId === item._id ? <LoaderCircle size={16} className="spin" /> : item.status === 'CLOSED' ? <BellRing size={16} /> : <ShieldCheck size={16} />}
                          {item.status === 'CLOSED' ? '重新打开' : '完成闭环'}
                        </button>
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan="7" className="org-table-empty">当前筛选条件下没有预警，说明这条租户链路暂时比较健康。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <Suspense fallback={<aside className="panel-card ops-panel-stack"><div className="org-inline-empty">正在加载人工预警面板...</div></aside>}>
          <AlertsManualCreatePanel
            busy={busy}
            createSeverityOptions={CREATE_SEVERITY_OPTIONS}
            draft={draft}
            draftUnitOptions={draftUnitOptions}
            farms={farms}
            handleCreateAlert={handleCreateAlert}
            notifyRoleOptions={NOTIFY_ROLE_OPTIONS}
            submitting={submitting}
            toggleNotifyRole={toggleNotifyRole}
            updateDraft={updateDraft}
          />
        </Suspense>
      </section>
    </div>
  );
}
