import { Blocks, Factory, LoaderCircle, ShieldCheck } from 'lucide-react';

export default function ConfigWritePanel({
  busy = false,
  canManage = false,
  farmDraft,
  groupOptions = [],
  handleCreateFarm,
  handleSaveIndicator,
  handleSaveRule,
  handleSaveStage,
  handleSaveUnit,
  handleUpdateFarm,
  indicatorDraft,
  indicators = [],
  newFarmDraft,
  operatorOptions = [],
  ruleDraft,
  saving = false,
  selectedFarmId = '',
  severityOptions = [],
  setFarmDraft,
  setIndicatorDraft,
  setNewFarmDraft,
  setRuleDraft,
  setStageDraft,
  setUnitDraft,
  speciesOptions = [],
  stageDraft,
  unitDraft,
  unitHealthOptions = [],
  unitStatusOptions = [],
  clearUnitDraft,
}) {
  return (
    <aside className="panel-card ops-panel-stack">
      <div className="panel-header compact">
        <div>
          <p className="panel-label">WRITE PANEL</p>
          <h4>配置写入动作</h4>
        </div>
        <Blocks size={18} strokeWidth={1.8} />
      </div>

      {!canManage ? (
        <div className="ops-callout muted">
          <ShieldCheck size={16} />
          <p>当前账号只有查看权限。只有 `OWNER / MANAGER` 才能修改场区、单元、物种能力包和预警规则。</p>
        </div>
      ) : null}

      <div className="ops-form-card">
        <strong>新增场区</strong>
        <label className="field-block"><span>场区名称</span><input value={newFarmDraft.farmName} onChange={(event) => setNewFarmDraft((current) => ({ ...current, farmName: event.target.value }))} /></label>
        <label className="field-block"><span>区域</span><input value={newFarmDraft.region} onChange={(event) => setNewFarmDraft((current) => ({ ...current, region: event.target.value }))} /></label>
        <label className="field-block"><span>地址</span><input value={newFarmDraft.address} onChange={(event) => setNewFarmDraft((current) => ({ ...current, address: event.target.value }))} /></label>
        <button type="button" className="primary-btn" onClick={handleCreateFarm} disabled={saving || busy || !canManage}>
          {saving ? <LoaderCircle size={16} className="spin" /> : <Factory size={16} />}
          创建场区
        </button>
      </div>

      <div className="ops-form-card">
        <strong>编辑当前场区</strong>
        <label className="field-block"><span>场区名称</span><input value={farmDraft.farmName} onChange={(event) => setFarmDraft((current) => ({ ...current, farmName: event.target.value }))} /></label>
        <label className="field-block"><span>区域</span><input value={farmDraft.region} onChange={(event) => setFarmDraft((current) => ({ ...current, region: event.target.value }))} /></label>
        <label className="field-block"><span>地址</span><input value={farmDraft.address} onChange={(event) => setFarmDraft((current) => ({ ...current, address: event.target.value }))} /></label>
        <div className="ops-two-column">
          <label className="field-block"><span>负责人</span><input value={farmDraft.managerName} onChange={(event) => setFarmDraft((current) => ({ ...current, managerName: event.target.value }))} /></label>
          <label className="field-block"><span>联系电话</span><input value={farmDraft.managerMobile} onChange={(event) => setFarmDraft((current) => ({ ...current, managerMobile: event.target.value }))} /></label>
        </div>
        <button type="button" className="secondary-btn" onClick={handleUpdateFarm} disabled={saving || busy || !canManage || !selectedFarmId}>
          {saving ? <LoaderCircle size={16} className="spin" /> : <ShieldCheck size={16} />}
          保存场区资料
        </button>
      </div>

      <div className="ops-form-card">
        <strong>{unitDraft.unitId ? '编辑养殖单元' : '新增养殖单元'}</strong>
        <label className="field-block"><span>单元名称</span><input value={unitDraft.unitName} onChange={(event) => setUnitDraft((current) => ({ ...current, unitName: event.target.value }))} /></label>
        <div className="ops-two-column">
          <label className="field-block">
            <span>物种</span>
            <select className="ops-select" value={unitDraft.speciesCode} onChange={(event) => setUnitDraft((current) => ({ ...current, speciesCode: event.target.value }))}>
              {speciesOptions.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
            </select>
          </label>
          <label className="field-block"><span>阶段代号</span><input value={unitDraft.stageCode} onChange={(event) => setUnitDraft((current) => ({ ...current, stageCode: event.target.value }))} placeholder="例如：piglet" /></label>
        </div>
        <div className="ops-two-column">
          <label className="field-block"><span>数量</span><input value={unitDraft.quantity} onChange={(event) => setUnitDraft((current) => ({ ...current, quantity: event.target.value }))} /></label>
          <label className="field-block"><span>容量</span><input value={unitDraft.capacity} onChange={(event) => setUnitDraft((current) => ({ ...current, capacity: event.target.value }))} /></label>
        </div>
        <div className="ops-two-column">
          <label className="field-block">
            <span>健康状态</span>
            <select className="ops-select" value={unitDraft.healthStatus} onChange={(event) => setUnitDraft((current) => ({ ...current, healthStatus: event.target.value }))}>
              {unitHealthOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="field-block">
            <span>单元状态</span>
            <select className="ops-select" value={unitDraft.status} onChange={(event) => setUnitDraft((current) => ({ ...current, status: event.target.value }))}>
              {unitStatusOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
        </div>
        <div className="org-editor-actions">
          <button type="button" className="primary-btn" onClick={handleSaveUnit} disabled={saving || busy || !canManage}>
            {saving ? <LoaderCircle size={16} className="spin" /> : <Factory size={16} />}
            {unitDraft.unitId ? '保存单元修改' : '创建单元'}
          </button>
          <button type="button" className="secondary-btn" onClick={clearUnitDraft} disabled={saving || busy}>
            清空表单
          </button>
        </div>
      </div>

      <div className="ops-form-card">
        <strong>指标 / 阶段 / 规则</strong>
        <label className="field-block"><span>指标代号</span><input value={indicatorDraft.indicatorCode} onChange={(event) => setIndicatorDraft((current) => ({ ...current, indicatorCode: event.target.value }))} /></label>
        <label className="field-block"><span>指标名称</span><input value={indicatorDraft.indicatorName} onChange={(event) => setIndicatorDraft((current) => ({ ...current, indicatorName: event.target.value }))} /></label>
        <div className="ops-two-column">
          <label className="field-block"><span>单位</span><input value={indicatorDraft.unit} onChange={(event) => setIndicatorDraft((current) => ({ ...current, unit: event.target.value }))} /></label>
          <label className="field-block">
            <span>分组</span>
            <select className="ops-select" value={indicatorDraft.groupCode} onChange={(event) => setIndicatorDraft((current) => ({ ...current, groupCode: event.target.value }))}>
              {groupOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
        </div>
        <button type="button" className="secondary-btn" onClick={handleSaveIndicator} disabled={saving || busy || !canManage}>保存指标</button>

        <div className="ops-two-column">
          <label className="field-block"><span>阶段代号</span><input value={stageDraft.stageCode} onChange={(event) => setStageDraft((current) => ({ ...current, stageCode: event.target.value }))} /></label>
          <label className="field-block"><span>阶段名称</span><input value={stageDraft.stageName} onChange={(event) => setStageDraft((current) => ({ ...current, stageName: event.target.value }))} /></label>
        </div>
        <label className="field-block"><span>排序</span><input value={stageDraft.sortOrder} onChange={(event) => setStageDraft((current) => ({ ...current, sortOrder: event.target.value }))} /></label>
        <button type="button" className="secondary-btn" onClick={handleSaveStage} disabled={saving || busy || !canManage}>保存阶段</button>

        <label className="field-block"><span>规则代号</span><input value={ruleDraft.ruleCode} onChange={(event) => setRuleDraft((current) => ({ ...current, ruleCode: event.target.value }))} /></label>
        <label className="field-block"><span>规则名称</span><input value={ruleDraft.ruleName} onChange={(event) => setRuleDraft((current) => ({ ...current, ruleName: event.target.value }))} /></label>
        <div className="ops-two-column">
          <label className="field-block">
            <span>指标</span>
            <select className="ops-select" value={ruleDraft.indicatorCode} onChange={(event) => setRuleDraft((current) => ({ ...current, indicatorCode: event.target.value }))}>
              {indicators.map((item) => <option key={item.indicatorCode} value={item.indicatorCode}>{item.indicatorName}</option>)}
            </select>
          </label>
          <label className="field-block">
            <span>比较符</span>
            <select className="ops-select" value={ruleDraft.operator} onChange={(event) => setRuleDraft((current) => ({ ...current, operator: event.target.value }))}>
              {operatorOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
        </div>
        <div className="ops-two-column">
          <label className="field-block"><span>阈值</span><input value={ruleDraft.thresholdValue} onChange={(event) => setRuleDraft((current) => ({ ...current, thresholdValue: event.target.value }))} /></label>
          <label className="field-block">
            <span>风险等级</span>
            <select className="ops-select" value={ruleDraft.severity} onChange={(event) => setRuleDraft((current) => ({ ...current, severity: event.target.value }))}>
              {severityOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
        </div>
        <label className="field-block"><span>处置建议</span><input value={ruleDraft.suggestion} onChange={(event) => setRuleDraft((current) => ({ ...current, suggestion: event.target.value }))} /></label>
        <button type="button" className="primary-btn" onClick={handleSaveRule} disabled={saving || busy || !canManage}>保存规则</button>
      </div>
    </aside>
  );
}
