import { LoaderCircle, Sprout } from 'lucide-react';

export default function ConfigSpeciesActionsPanel({
  bootstrapSpeciesCode = '',
  busy = false,
  canManage = false,
  farms = [],
  handleBootstrapSpecies,
  handleToggleSpeciesConfig,
  resolveSpeciesLabel,
  saving = false,
  selectedFarmId = '',
  setBootstrapSpeciesCode,
  speciesConfigs = [],
  templates = [],
}) {
  return (
    <div className="ops-form-card">
      <strong>启用 / 停用物种能力</strong>
      <div className="ops-card-list">
        {speciesConfigs.length ? speciesConfigs.map((item) => (
          <div key={item._id || item.speciesCode} className="ops-list-card ops-list-card--row">
            <div>
              <strong>{item.displayName || resolveSpeciesLabel(item.speciesCode, templates)}</strong>
              <span className="ops-muted">覆盖场区：{item.farmIds?.length ? item.farmIds.map((farmId) => farms.find((farm) => farm._id === farmId)?.farmName || farmId).join('、') : '全部场区'}</span>
            </div>
            <button type="button" className={item.enabled === false ? 'primary-btn' : 'secondary-btn'} onClick={() => void handleToggleSpeciesConfig(item)} disabled={saving || busy || !canManage}>
              {item.enabled === false ? '启用' : '停用'}
            </button>
          </div>
        )) : <div className="org-inline-empty">当前租户还没有导入任何物种能力包。</div>}
      </div>
      <div className="ops-two-column">
        {templates.length ? (
          <label className="field-block">
            <span>导入能力包</span>
            <select className="ops-select" value={bootstrapSpeciesCode} onChange={(event) => setBootstrapSpeciesCode(event.target.value)}>
              {templates.map((item) => (
                <option key={item.speciesCode} value={item.speciesCode}>{item.displayName || item.speciesCode}</option>
              ))}
            </select>
          </label>
        ) : (
          <div className="org-inline-empty">当前环境还没有可导入的物种模板，请先完成模板初始化。</div>
        )}
        <div className="org-editor-actions">
          <button type="button" className="primary-btn" onClick={handleBootstrapSpecies} disabled={saving || busy || !canManage || !selectedFarmId || !bootstrapSpeciesCode}>
            {saving ? <LoaderCircle size={16} className="spin" /> : <Sprout size={16} />}
            导入当前物种能力包
          </button>
        </div>
      </div>

    </div>
  );
}
