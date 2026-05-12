import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  LoaderCircle,
  LockKeyhole,
  RefreshCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  UserRoundCog,
  UsersRound,
  XCircle,
} from 'lucide-react';
import { listMembers, listTenantAuditLogs, listUnits, removeMember, searchUsers, updateMyProfile, upsertMember } from '../services/api';

const ROLE_OPTIONS = [
  { value: 'OWNER', label: 'OWNER / 老板', description: '可管理成员、角色与授权范围' },
  { value: 'MANAGER', label: 'MANAGER / 场长', description: '可查看成员，但不能修改权限' },
  { value: 'TECHNICIAN', label: 'TECHNICIAN / 技术员', description: '负责现场执行，不参与权限管理' },
];

const STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'ACTIVE / 启用' },
  { value: 'INACTIVE', label: 'INACTIVE / 停用' },
];

const OrganizationAccessEditor = lazy(() => import('./OrganizationAccessEditor'));
const OrganizationFooterPanels = lazy(() => import('./OrganizationFooterPanels'));

function createEmptyDraft() {
  return {
    displayName: '',
    role: 'TECHNICIAN',
    status: 'ACTIVE',
    farmIds: [],
    unitIds: [],
    identityId: '',
    profileCode: '',
    mobile: '',
    openid: '',
    userId: '',
    customUserId: '',
  };
}

function normalizeText(value) {
  return String(value || '').trim();
}

function getMemberIdentity(member = {}) {
  const raw = normalizeText(member.identityId || member.openid || member.userId || member.customUserId || member._id);
  if (!raw) {
    return '';
  }
  const segments = raw.split('__').filter(Boolean);
  return segments[segments.length - 1] || raw;
}

function normalizeDraft(member = {}) {
  return {
    displayName: normalizeText(member.displayName),
    role: normalizeText(member.role) || 'TECHNICIAN',
    status: normalizeText(member.status) || 'ACTIVE',
    farmIds: Array.isArray(member.farmIds) ? [...member.farmIds] : [],
    unitIds: Array.isArray(member.unitIds) ? [...member.unitIds] : [],
    identityId: getMemberIdentity(member),
    profileCode: normalizeText(member.profileCode),
    mobile: normalizeText(member.mobile),
    openid: normalizeText(member.openid),
    userId: normalizeText(member.userId),
    customUserId: normalizeText(member.customUserId),
  };
}

function buildIdentityPayload(source = {}) {
  const fields = ['identityId', 'openid', 'userId', 'customUserId'];
  return fields.reduce((result, field) => {
    const value = normalizeText(source[field]);
    if (value) {
      result[field] = value;
    }
    return result;
  }, {});
}

function buildProfileDraft(profile = {}) {
  return {
    displayName: normalizeText(profile.displayName),
    mobile: normalizeText(profile.mobile),
    avatarUrl: normalizeText(profile.avatarUrl),
  };
}

function compactPayload(payload = {}) {
  return Object.entries(payload).reduce((result, [key, value]) => {
    if (value === undefined || value === null || value === '') {
      return result;
    }
    result[key] = value;
    return result;
  }, {});
}

function roleLabel(role) {
  const matched = ROLE_OPTIONS.find((item) => item.value === role);
  return matched ? matched.label : role || '未分配';
}

function roleTone(role) {
  if (role === 'OWNER') {
    return 'owner';
  }
  if (role === 'MANAGER') {
    return 'manager';
  }
  return 'technician';
}

function statusLabel(status) {
  const matched = STATUS_OPTIONS.find((item) => item.value === status);
  return matched ? matched.label : status || '未知状态';
}

function formatScope(ids = [], entityMap = {}, emptyLabel) {
  if (!ids.length) {
    return emptyLabel;
  }
  const labels = ids.map((id) => entityMap[id]?.label || id);
  if (labels.length <= 2) {
    return labels.join('、');
  }
  return `${labels.slice(0, 2).join('、')} 等 ${labels.length} 项`;
}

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

function getTenantOptions(session) {
  const memberships = Array.isArray(session?.memberships) ? session.memberships : [];
  const tenantMap = session?.tenants || {};
  const tenantList = Array.isArray(session?.tenantList) ? session.tenantList : [];
  return memberships
    .filter((item) => item.status === 'ACTIVE')
    .map((item) => {
      const tenant = tenantMap[item.tenantId] || tenantList.find((tenantItem) => tenantItem._id === item.tenantId) || {};
      return {
        tenantId: item.tenantId,
        label: tenant.tenantName || item.tenantId,
        role: item.role || 'TECHNICIAN',
        tenantCode: tenant.tenantCode || '',
      };
    });
}

function isSelfMember(member, session) {
  const identityCandidates = [
    session?.identityId,
    session?.userProfile?.identityId,
    session?.principalId,
    session?.openid,
    session?.userId,
    session?.customUserId,
  ].filter(Boolean).map(normalizeText);
  return identityCandidates.some((item) => [
    getMemberIdentity(member),
    normalizeText(member?.openid),
    normalizeText(member?.userId),
    normalizeText(member?.customUserId),
  ].includes(item));
}

export default function OrganizationPage({
  session,
  workspace,
  busy = false,
  onRefresh,
  onSwitchTenant,
}) {
  const tenantId = session?.currentTenantId || '';
  const tenant = workspace?.tenantProfile?.tenant || {};
  const currentRole = session?.currentMembership?.role || '';
  const canReadMembers = ['OWNER', 'MANAGER'].includes(currentRole);
  const canManageMembers = currentRole === 'OWNER';
  const platformMode = !!session?.platformAccess?.enabled;
  const tenantOptions = useMemo(() => getTenantOptions(session), [session]);
  const farms = workspace?.farms || [];
  const farmMap = useMemo(() => farms.reduce((result, item) => {
    result[item._id] = { label: item.farmName || item._id };
    return result;
  }, {}), [farms]);

  const [members, setMembers] = useState([]);
  const [units, setUnits] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [editorMode, setEditorMode] = useState('edit');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [draft, setDraft] = useState(createEmptyDraft());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [profileDraft, setProfileDraft] = useState(() => buildProfileDraft(session?.userProfile));
  const [profileSaving, setProfileSaving] = useState(false);

  const currentMember = useMemo(
    () => members.find((item) => item._id === selectedMemberId) || null,
    [members, selectedMemberId],
  );

  const currentSearchProfile = useMemo(
    () => searchResults.find((item) => (item.profileId || item._id) === selectedProfileId) || null,
    [searchResults, selectedProfileId],
  );

  const unitMap = useMemo(() => units.reduce((result, item) => {
    result[item._id] = {
      label: item.unitName || item.unitCode || item._id,
      farmId: item.farmId || '',
    };
    return result;
  }, {}), [units]);

  const filteredUnits = useMemo(() => {
    if (!draft.farmIds.length) {
      return units;
    }
    const farmSet = new Set(draft.farmIds);
    return units.filter((item) => !item.farmId || farmSet.has(item.farmId));
  }, [draft.farmIds, units]);

  const activeMembers = useMemo(
    () => members.filter((item) => item.status === 'ACTIVE'),
    [members],
  );

  const scopedMembersCount = useMemo(
    () => activeMembers.filter((item) => (item.farmIds || []).length || (item.unitIds || []).length).length,
    [activeMembers],
  );

  const inactiveMembers = useMemo(
    () => members.filter((item) => item.status === 'INACTIVE'),
    [members],
  );

  const loadOrganization = useCallback(async () => {
    if (!tenantId || !canReadMembers) {
      setMembers([]);
      setUnits([]);
      setAuditLogs([]);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const [membersResult, unitsResult, auditResult] = await Promise.all([
        listMembers(tenantId),
        listUnits({ tenantId, status: 'ACTIVE', limit: 100 }),
        listTenantAuditLogs({ tenantId, limit: 12 }),
      ]);
      setMembers(membersResult.items || []);
      setUnits(unitsResult.items || []);
      setAuditLogs(auditResult.items || []);
    } catch (nextError) {
      setError(nextError.message || '组织权限数据加载失败');
    } finally {
      setLoading(false);
    }
  }, [tenantId, canReadMembers]);

  useEffect(() => {
    void loadOrganization();
  }, [loadOrganization]);

  useEffect(() => {
    setProfileDraft(buildProfileDraft(session?.userProfile));
  }, [session?.userProfile?.displayName, session?.userProfile?.mobile, session?.userProfile?.avatarUrl]);

  useEffect(() => {
    if (editorMode === 'create') {
      return;
    }

    if (!members.length) {
      if (selectedMemberId) {
        setSelectedMemberId('');
      }
      setDraft(createEmptyDraft());
      return;
    }

    if (!selectedMemberId || !members.some((item) => item._id === selectedMemberId)) {
      setSelectedMemberId(members[0]._id);
      return;
    }

    const matched = members.find((item) => item._id === selectedMemberId);
    setDraft(normalizeDraft(matched));
  }, [editorMode, members, selectedMemberId]);

  useEffect(() => {
    const allowedUnitIds = new Set(filteredUnits.map((item) => item._id));
    setDraft((current) => {
      const nextUnitIds = current.unitIds.filter((item) => allowedUnitIds.has(item));
      if (nextUnitIds.length === current.unitIds.length) {
        return current;
      }
      return {
        ...current,
        unitIds: nextUnitIds,
      };
    });
  }, [filteredUnits]);

  function resetFeedback() {
    setError('');
    setSuccess('');
  }

  function resetSearchState() {
    setSearchKeyword('');
    setSearchResults([]);
    setSelectedProfileId('');
  }

  function handleSelectMember(member) {
    resetFeedback();
    resetSearchState();
    setEditorMode('edit');
    setSelectedMemberId(member._id);
  }

  function handleCreateMember() {
    resetFeedback();
    resetSearchState();
    setEditorMode('create');
    setSelectedMemberId('');
    setDraft(createEmptyDraft());
  }

  function handleCancelCreate() {
    resetFeedback();
    resetSearchState();
    setEditorMode('edit');
    if (members[0]?._id) {
      setSelectedMemberId((current) => current || members[0]._id);
    }
  }

  function updateDraft(field, value) {
    resetFeedback();
    setDraft((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function toggleDraftArray(field, value) {
    resetFeedback();
    setDraft((current) => {
      const currentItems = current[field] || [];
      const nextItems = currentItems.includes(value)
        ? currentItems.filter((item) => item !== value)
        : [...currentItems, value];
      return {
        ...current,
        [field]: nextItems,
      };
    });
  }

  function handlePickProfile(profile) {
    resetFeedback();
    const membership = profile?.membership || null;
    setSelectedProfileId(profile.profileId || profile._id || '');
    setDraft((current) => ({
      ...current,
      displayName: normalizeText(profile.displayName) || current.displayName,
      role: normalizeText(membership?.role) || current.role,
      status: 'ACTIVE',
      farmIds: Array.isArray(membership?.farmIds) ? [...membership.farmIds] : current.farmIds,
      unitIds: Array.isArray(membership?.unitIds) ? [...membership.unitIds] : current.unitIds,
      identityId: normalizeText(profile.identityId),
      profileCode: normalizeText(profile.profileCode),
      mobile: normalizeText(profile.mobile),
      openid: normalizeText(profile.openid),
      userId: normalizeText(profile.userId),
      customUserId: normalizeText(profile.customUserId),
    }));
  }

  async function handleSearchProfiles() {
    if (!tenantId || !canManageMembers) {
      return;
    }

    setSearching(true);
    resetFeedback();
    try {
      const result = await searchUsers({
        tenantId,
        keyword: searchKeyword,
        excludeJoined: true,
        limit: 12,
      });
      const items = result.items || [];
      setSearchResults(items);
      const nextSelected = items[0] ? (items[0].profileId || items[0]._id || '') : '';
      setSelectedProfileId(nextSelected);
      if (items[0]) {
        handlePickProfile(items[0]);
      } else {
        setSuccess('未找到可加入当前租户的已登录用户，可让对方先登录一次再搜索。');
      }
    } catch (nextError) {
      setError(nextError.message || '搜索用户失败');
    } finally {
      setSearching(false);
    }
  }

  async function refreshAfterMutation(message) {
    await Promise.allSettled([
      loadOrganization(),
      typeof onRefresh === 'function' ? onRefresh() : Promise.resolve(),
    ]);
    setSuccess(message);
  }

  async function handleSaveProfile() {
    setProfileSaving(true);
    resetFeedback();
    try {
      await updateMyProfile({
        displayName: normalizeText(profileDraft.displayName),
        mobile: normalizeText(profileDraft.mobile),
      });
      await Promise.allSettled([
        typeof onRefresh === 'function' ? onRefresh() : Promise.resolve(),
      ]);
      setSuccess('你的加入资料已更新，其他租户 OWNER 现在可以通过 profileCode 或手机号搜索你。');
    } catch (nextError) {
      setError(nextError.message || '更新个人资料失败');
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleSaveMember() {
    if (!tenantId || !canManageMembers) {
      return;
    }

    const identityPayload = buildIdentityPayload(
      editorMode === 'create'
        ? draft
        : {
          identityId: getMemberIdentity(currentMember),
          openid: currentMember?.openid,
          userId: currentMember?.userId,
          customUserId: currentMember?.customUserId,
        },
    );

    if (!identityPayload.identityId && !identityPayload.openid && !identityPayload.userId && !identityPayload.customUserId) {
      setError('请先从搜索结果中选择用户，或至少填写一个成员标识（identityId、openid、userId 或 customUserId）');
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      await upsertMember(compactPayload({
        tenantId,
        role: draft.role,
        status: draft.status,
        displayName: normalizeText(draft.displayName),
        farmIds: draft.farmIds,
        unitIds: draft.unitIds,
        ...identityPayload,
      }));

      if (editorMode === 'create') {
        setEditorMode('edit');
        resetSearchState();
        setDraft(createEmptyDraft());
      }
      await refreshAfterMutation(editorMode === 'create' ? '成员已加入当前租户并完成角色授权。' : '成员权限已更新。');
    } catch (nextError) {
      setError(nextError.message || '保存成员失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivateMember() {
    if (!tenantId || !canManageMembers || !currentMember) {
      return;
    }

    setSaving(true);
    resetFeedback();
    try {
      await removeMember(compactPayload({
        tenantId,
        identityId: getMemberIdentity(currentMember),
        openid: currentMember.openid,
        userId: currentMember.userId,
        customUserId: currentMember.customUserId,
      }));
      await refreshAfterMutation('成员已停用，原有记录已保留。');
    } catch (nextError) {
      setError(nextError.message || '停用成员失败');
    } finally {
      setSaving(false);
    }
  }

  function handleTenantSwitch(nextTenantId) {
    if (!nextTenantId || nextTenantId === tenantId || typeof onSwitchTenant !== 'function') {
      return;
    }
    void onSwitchTenant(nextTenantId);
  }

  const currentTenantLabel = tenant.tenantName || tenantId || '未绑定租户';
  const currentRoleLabel = roleLabel(currentRole) || '未分配';

  return (
    <div className="page-wrap">
      {platformMode ? (
        <section className="drill-banner panel-card">
          <div>
            <p className="panel-label">PLATFORM DRILL-DOWN</p>
            <h4>当前是平台账号附带租户上下文，不等同于真实租户成员身份</h4>
            <p>如果当前账号并不在该租户的 `tenant_memberships` 里，组织权限接口会按无权访问处理。</p>
          </div>
        </section>
      ) : null}

      <section className="org-overview-grid">
        <article className="panel-card org-summary-card">
          <div className="org-summary-copy">
            <p className="panel-label">ORG ACCESS CONTROL</p>
            <h4>把租户切换、成员授权和角色分配收口到同一页</h4>
            <p>
              当前租户：<strong>{currentTenantLabel}</strong>；当前成员角色：<strong>{currentRoleLabel}</strong>。
              {canManageMembers
                ? ' 你可以直接新增成员、调整角色，以及按场区/单元分配访问范围。'
                : canReadMembers
                  ? ' 你可以查看成员与授权信息，但变更成员权限仍需 OWNER 操作。'
                  : ' 当前角色不具备读取组织权限数据的能力。'}
            </p>
          </div>
          <div className="org-summary-meta">
            <div className="status-pill">
              <span>tenantCode</span>
              <strong>{tenant.tenantCode || '待生成'}</strong>
            </div>
            <div className="status-pill">
              <span>当前角色</span>
              <strong>{currentRole || 'UNSET'}</strong>
            </div>
            <div className="status-pill">
              <span>访问模式</span>
              <strong>{canManageMembers ? 'OWNER 管理态' : canReadMembers ? 'MANAGER 只读态' : '只读受限'}</strong>
            </div>
          </div>
        </article>

        <article className="panel-card tenant-switch-panel">
          <div className="panel-header compact">
            <div>
              <p className="panel-label">TENANT CONTEXT</p>
              <h4>当前账号可切换的租户</h4>
            </div>
            <button type="button" className="text-btn" onClick={() => void loadOrganization()} disabled={loading || busy || !canReadMembers}>
              {loading ? <LoaderCircle size={16} className="spin" /> : <RefreshCcw size={16} />}
              刷新成员
            </button>
          </div>
          <div className="tenant-switch-list">
            {tenantOptions.length ? tenantOptions.map((item) => {
              const active = item.tenantId === tenantId;
              return (
                <button
                  key={item.tenantId}
                  type="button"
                  className={`tenant-switch-item${active ? ' is-active' : ''}`}
                  onClick={() => handleTenantSwitch(item.tenantId)}
                  disabled={busy || active}
                >
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.role || 'TECHNICIAN'} · {item.tenantCode || item.tenantId}</small>
                  </span>
                  <span className={`tenant-switch-badge${active ? ' is-attached' : ''}`}>{active ? '当前会话' : '切换'}</span>
                </button>
              );
            }) : (
              <div className="platform-empty">当前账号只有一个租户上下文，暂无额外可切换项。</div>
            )}
          </div>
        </article>

        <article className="panel-card org-self-card span-two">
          <div className="panel-header">
            <div>
              <p className="panel-label">JOINING PROFILE</p>
              <h4>先维护自己的加入资料，再让租户 OWNER 搜索你</h4>
              <p className="table-subcopy">当前 profileCode：{session?.userProfile?.profileCode || '未生成'}。Owner 可按 `profileCode / 手机号 / 昵称 / identityId` 搜索你并加入租户。</p>
            </div>
            <div className="org-chip-row">
              <span className="org-chip">profileCode · {session?.userProfile?.profileCode || '未生成'}</span>
              <span className="org-chip">identityId · {session?.userProfile?.identityId || session?.principalId || '未记录'}</span>
            </div>
          </div>
          <div className="org-profile-grid">
            <label className="field-block">
              <span>加入资料昵称</span>
              <input
                value={profileDraft.displayName}
                onChange={(event) => setProfileDraft((current) => ({ ...current, displayName: event.target.value }))}
                placeholder="例如：张场长"
              />
            </label>
            <label className="field-block">
              <span>手机号</span>
              <input
                value={profileDraft.mobile}
                onChange={(event) => setProfileDraft((current) => ({ ...current, mobile: event.target.value }))}
                placeholder="用于租户 OWNER 搜索你"
              />
            </label>
          </div>
          <div className="org-callout muted">
            <UsersRound size={16} />
            <p>如果对方还搜不到你，先确认你已经登录过一次后台或小程序，这样 `user_profiles` 才会自动建档。</p>
          </div>
          <div className="org-editor-actions">
            <button type="button" className="primary-btn" onClick={handleSaveProfile} disabled={profileSaving || busy}>
              {profileSaving ? <LoaderCircle size={16} className="spin" /> : <ShieldCheck size={16} />}
              保存我的加入资料
            </button>
          </div>
        </article>
      </section>

      {error ? (
        <section className="toast-error panel-card">
          <strong>组织权限操作提示</strong>
          <p>{error}</p>
        </section>
      ) : null}

      {success ? (
        <section className="toast-success panel-card">
          <strong>操作已完成</strong>
          <p>{success}</p>
        </section>
      ) : null}

      {!canReadMembers ? (
        <section className="panel-card org-empty-state">
          <ShieldAlert size={20} />
          <div>
            <h4>当前账号还不能读取成员列表</h4>
            <p>
              后端 `listMembers` 要求至少具备 `MANAGER` 租户角色；如果你现在是技术员，或平台账号只附带了租户上下文但未真正加入该租户，就会停在这里。
            </p>
          </div>
        </section>
      ) : (
        <>
          <section className="metric-grid">
            <article className="metric-card">
              <span>活跃成员</span>
              <strong>{activeMembers.length}</strong>
              <small>当前租户启用中的账号</small>
            </article>
            <article className="metric-card">
              <span>OWNER / MANAGER</span>
              <strong>{activeMembers.filter((item) => ['OWNER', 'MANAGER'].includes(item.role)).length}</strong>
              <small>具备组织查看或管理能力</small>
            </article>
            <article className="metric-card">
              <span>TECHNICIAN</span>
              <strong>{activeMembers.filter((item) => item.role === 'TECHNICIAN').length}</strong>
              <small>执行端账号规模</small>
            </article>
            <article className="metric-card">
              <span>停用成员</span>
              <strong>{inactiveMembers.length}</strong>
              <small>可通过编辑器恢复并重新授权</small>
            </article>
            <article className="metric-card">
              <span>范围化授权</span>
              <strong>{scopedMembersCount}</strong>
              <small>已按场区/单元裁剪访问范围</small>
            </article>
          </section>

          <section className="org-content-grid">
            <article className="panel-card org-table-card span-two">
              <div className="panel-header">
                <div>
                  <p className="panel-label">MEMBER MATRIX</p>
                  <h4>成员、角色与授权范围</h4>
                  <p className="table-subcopy">后端能力来自 `tenant_memberships`，当前页已接通真实 `listMembers / upsertMember / removeMember` 链路。</p>
                </div>
                {canManageMembers ? (
                  <button type="button" className="primary-btn" onClick={handleCreateMember} disabled={saving || busy}>
                    <UserPlus size={16} />
                    新增成员
                  </button>
                ) : null}
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>成员</th>
                      <th>角色</th>
                      <th>场区范围</th>
                      <th>单元范围</th>
                      <th>状态</th>
                      <th>更新时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan="6" className="org-table-empty">正在加载成员与授权数据…</td>
                      </tr>
                    ) : members.length ? members.map((member) => {
                      const focused = editorMode !== 'create' && member._id === selectedMemberId;
                      return (
                        <tr key={member._id} className={focused ? 'table-row-focus' : ''}>
                          <td>
                            <button type="button" className="org-member-link" onClick={() => handleSelectMember(member)}>
                              <strong>{member.displayName || getMemberIdentity(member) || '未命名成员'}</strong>
                              <small>{member.openid || member.userId || member.customUserId || getMemberIdentity(member)}</small>
                            </button>
                          </td>
                          <td>
                            <span className={`org-chip org-chip--${roleTone(member.role)}`}>{roleLabel(member.role)}</span>
                          </td>
                          <td>{formatScope(member.farmIds, farmMap, '全部场区')}</td>
                          <td>{formatScope(member.unitIds, unitMap, '全部单元')}</td>
                          <td>
                            <span className={`org-chip${member.status === 'ACTIVE' ? '' : ' org-chip--muted'}`}>{statusLabel(member.status)}</span>
                          </td>
                          <td>{formatDateTime(member.updatedAt || member.createdAt)}</td>
                        </tr>
                      );
                    }) : (
                      <tr>
                        <td colSpan="6" className="org-table-empty">当前租户还没有成员记录，OWNER 可以从右侧直接补录第一个成员。</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </article>

            <Suspense fallback={<aside className="panel-card org-editor-card"><div className="org-inline-empty">正在加载权限编辑器...</div></aside>}>
              <aside className="panel-card org-editor-card">
                <div className="panel-header compact">
                  <div>
                    <p className="panel-label">ACCESS EDITOR</p>
                    <h4>{canManageMembers ? (editorMode === 'create' ? '新增成员' : '编辑权限') : '成员详情'}</h4>
                  </div>
                  {canManageMembers && editorMode === 'create' ? (
                    <button type="button" className="text-btn" onClick={handleCancelCreate} disabled={saving}>
                      取消新增
                    </button>
                  ) : null}
                </div>
                <OrganizationAccessEditor
                  busy={busy}
                  canManageMembers={canManageMembers}
                  currentMember={currentMember}
                  currentSearchProfile={currentSearchProfile}
                  draft={draft}
                  editorMode={editorMode}
                  farmMap={farmMap}
                  farms={farms}
                  filteredUnits={filteredUnits}
                  formatDateTime={formatDateTime}
                  formatScope={formatScope}
                  getMemberIdentity={getMemberIdentity}
                  handleCancelCreate={handleCancelCreate}
                  handleDeactivateMember={handleDeactivateMember}
                  handlePickProfile={handlePickProfile}
                  handleSaveMember={handleSaveMember}
                  handleSearchProfiles={handleSearchProfiles}
                  isSelfMember={isSelfMember}
                  resetSearchState={resetSearchState}
                  roleLabel={roleLabel}
                  roleOptions={ROLE_OPTIONS}
                  roleTone={roleTone}
                  saving={saving}
                  searchKeyword={searchKeyword}
                  searchResults={searchResults}
                  searching={searching}
                  selectedProfileId={selectedProfileId}
                  session={session}
                  setSearchKeyword={setSearchKeyword}
                  statusLabel={statusLabel}
                  statusOptions={STATUS_OPTIONS}
                  toggleDraftArray={toggleDraftArray}
                  unitMap={unitMap}
                  updateDraft={updateDraft}
                />
              </aside>
            </Suspense>
          </section>

          <Suspense fallback={<section className="footer-strip"><article className="panel-card bullet-panel"><div className="org-inline-empty">正在加载审计与说明面板...</div></article></section>}>
            <OrganizationFooterPanels auditLogs={auditLogs} formatDateTime={formatDateTime} roleOptions={ROLE_OPTIONS} />
          </Suspense>
        </>
      )}
    </div>
  );
}
