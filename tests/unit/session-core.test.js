const test = require('node:test');
const assert = require('node:assert/strict');

const sessionCore = require('../../cloudfunctions/_shared/session-core');

test('resolveIdentityFromContext 优先使用 openId 作为主身份', () => {
  const identity = sessionCore.resolveIdentityFromContext(
    { OPENID: 'wx-openid', APPID: 'wx-app', UNIONID: 'wx-union' },
    { uid: 'cloud-uid', customUserId: 'custom-user' },
  );

  assert.deepEqual(identity, {
    openId: 'wx-openid',
    appId: 'wx-app',
    unionId: 'wx-union',
    uid: 'cloud-uid',
    customUserId: 'custom-user',
    principalId: 'wx-openid',
    identityType: 'WECHAT',
  });
});

test('buildMembershipQueries 会去重并覆盖多身份查询候选', () => {
  const queries = sessionCore.buildMembershipQueries({
    openId: 'wx-openid',
    uid: 'cloud-uid',
    customUserId: 'custom-user',
    principalId: 'wx-openid',
  });

  assert.deepEqual(queries, [
    { field: 'openid', value: 'wx-openid' },
    { field: 'userId', value: 'cloud-uid' },
    { field: 'customUserId', value: 'custom-user' },
    { field: 'userId', value: 'wx-openid' },
    { field: 'customUserId', value: 'wx-openid' },
  ]);
});

test('resolveCurrentTenant 优先返回仍有效的 currentTenantId', async () => {
  const tenantId = await sessionCore.resolveCurrentTenant(
    { currentTenantId: 'tenant-b' },
    [
      { tenantId: 'tenant-a', status: 'ACTIVE', isDefault: true },
      { tenantId: 'tenant-b', status: 'ACTIVE', isDefault: false },
    ],
    { enabled: false },
  );

  assert.equal(tenantId, 'tenant-b');
});

test('resolveCurrentTenant 在平台视角下允许附带未归档租户', async () => {
  const loadCalls = [];
  const tenantId = await sessionCore.resolveCurrentTenant(
    { currentTenantId: 'tenant-platform' },
    [{ tenantId: 'tenant-a', status: 'ACTIVE', isDefault: true }],
    { enabled: true },
    async (value) => {
      loadCalls.push(value);
      return { _id: value, status: 'ACTIVE' };
    },
  );

  assert.equal(tenantId, 'tenant-platform');
  assert.deepEqual(loadCalls, ['tenant-platform']);
});

test('buildSessionEnvelope 会生成当前租户、平台权限与 onboarding 标记', () => {
  const envelope = sessionCore.buildSessionEnvelope({
    identity: {
      openId: 'wx-openid',
      appId: 'wx-app',
      unionId: 'wx-union',
      uid: 'cloud-uid',
      customUserId: '',
      principalId: 'wx-openid',
      identityType: 'WECHAT',
    },
    profile: {
      _id: 'profile-1',
      profileCode: 'P001',
      displayName: '测试用户',
      mobile: '13800000000',
      status: 'ACTIVE',
    },
    memberships: [
      {
        _id: 'membership-1',
        tenantId: 'tenant-a',
        identityId: 'wx-openid',
        role: 'OWNER',
        status: 'ACTIVE',
        isDefault: true,
      },
    ],
    currentTenantId: 'tenant-a',
    tenants: [
      { _id: 'tenant-a', tenantName: 'A 企业', tenantCode: 'A001', status: 'ACTIVE' },
    ],
    platformAccess: { enabled: true, role: 'OPS', displayName: '平台运营', scope: 'ALL' },
  });

  assert.equal(envelope.currentTenantId, 'tenant-a');
  assert.equal(envelope.currentMembership.tenantId, 'tenant-a');
  assert.equal(envelope.userProfile.displayName, '测试用户');
  assert.equal(envelope.platformAccess.role, 'OPS');
  assert.equal(envelope.needsOnboarding, false);
  assert.equal(envelope.tenants['tenant-a'].tenantName, 'A 企业');
});

test('toClientSession 会把数组 tenants 规范化为 tenantMap 并保留 currentMembership', () => {
  const session = sessionCore.toClientSession({
    principalId: 'wx-openid',
    identityType: 'WECHAT',
    currentTenantId: 'tenant-a',
    memberships: [
      {
        _id: 'membership-1',
        tenantId: 'tenant-a',
        identityId: 'wx-openid',
        role: 'OWNER',
        status: 'ACTIVE',
      },
    ],
    tenants: [
      { _id: 'tenant-a', tenantName: 'A 企业', tenantCode: 'A001', status: 'ACTIVE' },
    ],
    userProfile: {
      _id: 'profile-1',
      displayName: '测试用户',
      currentTenantId: 'tenant-a',
    },
  });

  assert.equal(session.currentMembership.tenantId, 'tenant-a');
  assert.equal(session.tenantMap['tenant-a'].tenantCode, 'A001');
  assert.equal(session.userProfile.currentTenantId, 'tenant-a');
});
