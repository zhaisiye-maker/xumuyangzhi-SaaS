import { Bot, Clock3 } from 'lucide-react';
import { cloudbaseConfig } from '../config/cloudbase';
import { runtimeMeta } from '../config/runtime';

const DECLARED_SCHEDULER_JOBS = [
  { name: 'weatherSync', description: '天气快照同步' },
  { name: 'marketSync', description: '行情同步与兜底' },
  { name: 'aggregateMetrics', description: '指标聚合' },
  { name: 'buildReportSnapshots', description: '日报快照构建' },
  { name: 'pushDailyReport', description: '日报推送' },
  { name: 'pushRoleNotifications', description: '角色通知推送' },
];

const RUNTIME_BOUNDARIES = [
  '云函数实例健康状态仍未接实例级实时探针。',
  '调度任务最近执行结果与关键数据新鲜度已可读，但仍不是 CLS / APM 级运维监控。',
  '当前页面展示的是真实业务摘要 + 调度摘要 + 代码配置，不冒充实时运维大屏。',
];

export default function SystemRuntimeFooter() {
  return (
    <section className="footer-strip">
      <article className="runtime-panel panel-card">
        <div className="panel-header compact">
          <div>
            <p className="panel-label">CODE CONFIG</p>
            <h4>当前代码配置</h4>
          </div>
          <Bot size={18} strokeWidth={1.8} />
        </div>
        <div className="status-grid">
          <div className="status-pill"><span>appName</span><strong>{runtimeMeta.appName}</strong></div>
          <div className="status-pill"><span>env</span><strong>{cloudbaseConfig.env}</strong></div>
          <div className="status-pill"><span>clientId</span><strong>{cloudbaseConfig.clientId}</strong></div>
          <div className="status-pill"><span>region</span><strong>{cloudbaseConfig.region}</strong></div>
          <div className="status-pill"><span>package</span><strong>{runtimeMeta.packageName}</strong></div>
        </div>
      </article>

      <article className="runtime-panel panel-card">
        <div className="panel-header compact">
          <div>
            <p className="panel-label">DECLARED CAPABILITIES</p>
            <h4>代码声明能力（非实时探针）</h4>
          </div>
          <Clock3 size={18} strokeWidth={1.8} />
        </div>
        <div className="ops-form-card">
          <strong>已接线云函数</strong>
          <div className="function-list">
            {runtimeMeta.functions.map((item) => (
              <div key={item.name} className="function-chip">
                <span>{item.name}</span>
                <strong>{item.status}</strong>
              </div>
            ))}
          </div>
        </div>
        <div className="ops-form-card">
          <strong>代码内声明的调度任务</strong>
          <div className="function-list">
            {DECLARED_SCHEDULER_JOBS.map((item) => (
              <div key={item.name} className="function-chip">
                <span>{item.name}</span>
                <strong>{item.description}</strong>
              </div>
            ))}
          </div>
        </div>
        <div className="ops-form-card">
          <strong>当前边界</strong>
          <ul>
            {RUNTIME_BOUNDARIES.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </article>
    </section>
  );
}
