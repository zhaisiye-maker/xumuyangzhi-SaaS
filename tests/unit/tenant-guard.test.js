const test = require('node:test');
const assert = require('node:assert/strict');

const tenantGuard = require('../../cloudfunctions/bff/lib/tenant-guard');
const { AppError } = require('../../cloudfunctions/bff/lib/validator');

function buildSession(overrides = {}) {
  return {
    currentTenantId: 'tenant-a',
    identityId: 'identity-1',
    principalId: 'principal-1',
    openid: 'openid-1',
    userId: 'user-1',
    customUserId: '',
    userProfile: { displayName: '测试用户' },
    memberships: [
      {
        _id: 'membership-1',
        tenantId: 'tenant-a',
        role: 'MANAGER',
        status: 'ACTIVE',
        farmIds: ['farm-a'],
        unitIds: ['unit-a'],
      },
    ],
    platformAccess: { enabled: false, role: '', displayName: '', scope: '' },
    ...overrides,
  };
}

test('ensureRole 会返回满足权限要求的 membership', () => {
  const membership = tenantGuard.ensureRole(buildSession(), 'TECHNICIAN', 'tenant-a');
  assert.equal(membership.role, 'MANAGER');
});

test('ensureTenantReadAccess 在平台附带租户时返回平台 membership', () => {
  const membership = tenantGuard.ensureTenantReadAccess(buildSession({
    currentTenantId: 'tenant-platform',
    memberships: [],
    platformAccess: { enabled: true, role: 'OPS', displayName: '平台运营', scope: 'ALL' },
  }), 'TECHNICIAN', 'tenant-platform');

  assert.equal(membership.accessMode, 'PLATFORM');
  assert.equal(membership.role, 'OWNER');
  assert.equal(membership.tenantId, 'tenant-platform');
});

test('ensureTenantReadAccess 在权限不足时抛出 FORBIDDEN', () => {
  assert.throws(
    () => tenantGuard.ensureTenantReadAccess(buildSession({
      memberships: [{ tenantId: 'tenant-a', role: 'TECHNICIAN', status: 'ACTIVE', farmIds: [], unitIds: [] }],
    }), 'MANAGER', 'tenant-a'),
    (error) => error instanceof AppError && error.code === 'FORBIDDEN' && /需要 MANAGER 权限/.test(error.message),
  );
});

test('ensureFarmScope 和 ensureUnitScope 会阻止越权访问', () => {
  const membership = buildSession().memberships[0];

  assert.equal(tenantGuard.ensureFarmScope(membership, 'farm-a'), true);
  assert.equal(tenantGuard.ensureUnitScope(membership, 'unit-a'), true);

  assert.throws(
    () => tenantGuard.ensureFarmScope(membership, 'farm-b'),
    (error) => error instanceof AppError && error.code === 'FORBIDDEN' && /养殖场/.test(error.message),
  );

  assert.throws(
    () => tenantGuard.ensureUnitScope(membership, 'unit-b'),
    (error) => error instanceof AppError && error.code === 'FORBIDDEN' && /养殖单元/.test(error.message),
  );
});
