import {
  LoaderCircle,
  LockKeyhole,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserRoundCog,
  XCircle,
} from 'lucide-react';

export default function OrganizationAccessEditor({
  busy = false,
  canManageMembers = false,
  currentMember = null,
  currentSearchProfile = null,
  draft,
  editorMode = 'edit',
  farmMap = {},
  farms = [],
  filteredUnits = [],
  formatDateTime,
  formatScope,
  getMemberIdentity,
  handleCancelCreate,
  handleDeactivateMember,
  handlePickProfile,
  handleSaveMember,
  handleSearchProfiles,
  isSelfMember,
  roleLabel,
  roleOptions = [],
  roleTone,
  saving = false,
  searchKeyword = '',
  searchResults = [],
  searching = false,
  selectedProfileId = '',
  session,
  setSearchKeyword,
  statusLabel,
  statusOptions = [],
  toggleDraftArray,
  unitMap = {},
  updateDraft,
  resetSearchState,
}) {
  if (canManageMembers) {
    return (
      <div className="org-editor-form">
        <label className="field-block">
          <span>成员称呼</span>
          <input
            value={draft.displayName}
            onChange={(event) => updateDraft('displayName', event.target.value)}
            placeholder="例如：张场长"
          />
        </label>

        <div className="org-form-grid">
          <label className="field-block">
            <span>角色</span>
            <select value={draft.role} onChange={(event) => updateDraft('role', event.target.value)}>
              {roleOptions.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="field-block">
            <span>状态</span>
            <select value={draft.status} onChange={(event) => updateDraft('status', event.target.value)}>
              {statusOptions.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
        </div>

        {editorMode === 'create' ? (
          <>
            <div className="org-scope-block">
              <div className="org-block-head">
                <strong>先查找已登录用户</strong>
                <button type="button" className="text-btn" onClick={resetSearchState} disabled={searching || saving}>
                  清空结果
                </button>
              </div>
              <div className="org-search-toolbar">
                <label className="field-block">
                  <span>搜索关键词</span>
                  <input
                    value={searchKeyword}
                    onChange={(event) => setSearchKeyword(event.target.value)}
                    placeholder="输入 profileCode、手机号、昵称或 identityId"
                  />
                </label>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => void handleSearchProfiles()}
                  disabled={searching || saving || busy}
                >
                  {searching ? <LoaderCircle size={16} className="spin" /> : <Search size={16} />}
                  搜索用户
                </button>
              </div>
              {searchResults.length ? (
                <div className="tenant-switch-list">
                  {searchResults.map((profile) => {
                    const profileKey = profile.profileId || profile._id;
                    const selected = profileKey === selectedProfileId;
                    return (
                      <button
                        key={profileKey}
                        type="button"
                        className={`tenant-switch-item${selected ? ' is-active' : ''}`}
                        onClick={() => handlePickProfile(profile)}
                      >
                        <span>
                          <strong>{profile.displayName || profile.profileCode || profile.identityId || '未命名用户'}</strong>
                          <small>
                            {profile.profileCode || profile.identityId || '未分配识别码'}
                            {profile.mobile ? ` · ${profile.mobile}` : ''}
                          </small>
                        </span>
                        <span className={`tenant-switch-badge${selected ? ' is-attached' : ''}`}>
                          {selected ? '已选中' : (profile.membership ? '恢复' : '选择')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="org-search-empty">让待加入成员先登录一次系统，再回来用 profileCode 或手机号搜索。</div>
              )}
              {currentSearchProfile ? (
                <div className="org-callout muted">
                  <UserRoundCog size={16} />
                  <p>
                    已选择 <strong>{currentSearchProfile.displayName || currentSearchProfile.profileCode || currentSearchProfile.identityId}</strong>。
                    {currentSearchProfile.membership
                      ? ' 该用户在当前租户已有停用记录，保存后会恢复并沿用原有身份主键。'
                      : ' 保存后会创建 ACTIVE membership，对方刷新会话后即可进入当前租户。'}
                  </p>
                </div>
              ) : null}
            </div>

            <div className="org-identity-grid">
              <label className="field-block">
                <span>identityId</span>
                <input
                  value={draft.identityId}
                  onChange={(event) => updateDraft('identityId', event.target.value)}
                  placeholder="优先填写 CloudBase 主身份 ID"
                />
              </label>
              <label className="field-block">
                <span>profileCode</span>
                <input
                  value={draft.profileCode}
                  onChange={(event) => updateDraft('profileCode', event.target.value)}
                  placeholder="搜索结果会自动回填"
                  disabled
                />
              </label>
              <label className="field-block">
                <span>手机号</span>
                <input
                  value={draft.mobile}
                  onChange={(event) => updateDraft('mobile', event.target.value)}
                  placeholder="仅作显示参考"
                  disabled
                />
              </label>
              <label className="field-block">
                <span>openid</span>
                <input
                  value={draft.openid}
                  onChange={(event) => updateDraft('openid', event.target.value)}
                  placeholder="可选，用于兼容旧成员标识"
                />
              </label>
              <label className="field-block">
                <span>userId</span>
                <input
                  value={draft.userId}
                  onChange={(event) => updateDraft('userId', event.target.value)}
                  placeholder="可选"
                />
              </label>
              <label className="field-block">
                <span>customUserId</span>
                <input
                  value={draft.customUserId}
                  onChange={(event) => updateDraft('customUserId', event.target.value)}
                  placeholder="可选"
                />
              </label>
            </div>
          </>
        ) : currentMember ? (
          <div className="org-readonly-grid">
            <div className="status-pill">
              <span>identityId</span>
              <strong>{getMemberIdentity(currentMember) || '未记录'}</strong>
            </div>
            <div className="status-pill">
              <span>openid</span>
              <strong>{currentMember.openid || '未记录'}</strong>
            </div>
          </div>
        ) : null}

        <div className="org-scope-block">
          <div className="org-block-head">
            <strong>场区授权</strong>
            <button type="button" className="text-btn" onClick={() => updateDraft('farmIds', [])}>恢复全部场区</button>
          </div>
          <div className="org-option-grid">
            {farms.length ? farms.map((farm) => {
              const active = draft.farmIds.includes(farm._id);
              return (
                <label key={farm._id} className={`org-option-card${active ? ' is-active' : ''}`}>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleDraftArray('farmIds', farm._id)}
                  />
                  <span>
                    <strong>{farm.farmName || farm._id}</strong>
                    <small>{active ? '已纳入可见范围' : '未单独限制'}</small>
                  </span>
                </label>
              );
            }) : <div className="org-inline-empty">当前租户还没有场区数据。</div>}
          </div>
        </div>

        <div className="org-scope-block">
          <div className="org-block-head">
            <strong>单元授权</strong>
            <button type="button" className="text-btn" onClick={() => updateDraft('unitIds', [])}>恢复全部单元</button>
          </div>
          <div className="org-option-grid compact">
            {filteredUnits.length ? filteredUnits.map((unit) => {
              const active = draft.unitIds.includes(unit._id);
              return (
                <label key={unit._id} className={`org-option-card${active ? ' is-active' : ''}`}>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleDraftArray('unitIds', unit._id)}
                  />
                  <span>
                    <strong>{unit.unitName || unit.unitCode || unit._id}</strong>
                    <small>{farmMap[unit.farmId]?.label || unit.farmId || '未绑定场区'}</small>
                  </span>
                </label>
              );
            }) : <div className="org-inline-empty">当前筛选范围内没有可授权单元。</div>}
          </div>
        </div>

        <div className="org-callout">
          <UserRoundCog size={16} />
          <p>
            这版后台已经支持<strong>先查找已登录用户，再把他加入当前租户</strong>；如果还搜不到目标成员，可先让对方登录一次并完善上方加入资料。
          </p>
        </div>

        {editorMode !== 'create' && currentMember?.status === 'INACTIVE' ? (
          <div className="org-callout muted">
            <ShieldAlert size={16} />
            <p>当前成员处于停用状态。把状态切回 `ACTIVE` 后保存，即可恢复其租户访问能力。</p>
          </div>
        ) : null}

        <div className="org-editor-actions">
          <button type="button" className="primary-btn" onClick={handleSaveMember} disabled={saving || busy}>
            {saving ? <LoaderCircle size={16} className="spin" /> : <ShieldCheck size={16} />}
            {editorMode === 'create' ? '保存并授权成员' : currentMember?.status === 'INACTIVE' ? '恢复成员并保存' : '保存权限调整'}
          </button>
          <button
            type="button"
            className="secondary-btn"
            onClick={handleDeactivateMember}
            disabled={saving || busy || editorMode === 'create' || !currentMember || isSelfMember(currentMember, session)}
          >
            <XCircle size={16} />
            停用成员
          </button>
        </div>
        {currentMember && isSelfMember(currentMember, session) ? (
          <p className="table-subcopy">当前登录成员不能在这里被停用，也不能把自己的 OWNER 权限降级，避免把当前后台会话锁死。</p>
        ) : currentMember?.role === 'OWNER' && currentMember?.status === 'ACTIVE' ? (
          <p className="table-subcopy">系统会阻止停用或降级最后一个启用中的 OWNER，确保租户始终保留管理入口。</p>
        ) : null}
      </div>
    );
  }

  if (currentMember) {
    return (
      <div className="org-readonly-panel">
        <div className="org-chip-row">
          <span className={`org-chip org-chip--${roleTone(currentMember.role)}`}>{roleLabel(currentMember.role)}</span>
          <span className={`org-chip${currentMember.status === 'ACTIVE' ? '' : ' org-chip--muted'}`}>{statusLabel(currentMember.status)}</span>
        </div>
        <div className="org-readonly-list">
          <div>
            <span>成员标识</span>
            <strong>{getMemberIdentity(currentMember) || '未记录'}</strong>
          </div>
          <div>
            <span>可见场区</span>
            <strong>{formatScope(currentMember.farmIds, farmMap, '全部场区')}</strong>
          </div>
          <div>
            <span>可见单元</span>
            <strong>{formatScope(currentMember.unitIds, unitMap, '全部单元')}</strong>
          </div>
          <div>
            <span>最后更新</span>
            <strong>{formatDateTime(currentMember.updatedAt || currentMember.createdAt)}</strong>
          </div>
        </div>
        <div className="org-callout muted">
          <LockKeyhole size={16} />
          <p>当前账号只有查看权限。若要修改成员角色、范围或状态，需要切换到该租户的 OWNER 身份。</p>
        </div>
      </div>
    );
  }

  return <div className="org-inline-empty">请先从左侧列表选择一个成员查看详情。</div>;
}
