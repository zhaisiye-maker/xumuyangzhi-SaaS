const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { loadWithMocks } = require('../helpers/module-mocks');

const bffModulePath = path.join(__dirname, '../../cloudfunctions/bff/index');

class MockAppError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function mockAssert(condition, code, message) {
  if (!condition) {
    throw new MockAppError(code, message);
  }
}

test('bff 入口可分发 getSystemStatus 并返回标准响应', async () => {
  let receivedArgs = null;
  const fakeSession = {
    currentTenantId: 'tenant-a',
    currentMembership: { tenantId: 'tenant-a', role: 'OWNER' },
    needsOnboarding: false,
  };

  const { module: bff, restore } = loadWithMocks(bffModulePath, {
    './lib/db': {
      cloud: {
        getWXContext: () => ({ OPENID: 'openid-1' }),
      },
    },
    './lib/auth': {
      buildSession: async () => fakeSession,
      toClientSession: (session) => session,
    },
    './lib/validator': {
      AppError: MockAppError,
      assert: mockAssert,
    },
    './handlers/tenant': {},
    './handlers/farm': {},
    './handlers/species': {},
    './handlers/metrics': {},
    './handlers/alerts': {},
    './handlers/analysis': {},
    './handlers/reporting': {},
    './handlers/ai': {},
    './handlers/message': {},
    './handlers/system': {
      getSystemStatus: async (args) => {
        receivedArgs = args;
        return { scope: { tenantId: 'tenant-a' }, scheduler: { jobs: [] }, probes: [] };
      },
    },
  });

  try {
    const result = await bff.main({
      action: 'getSystemStatus',
      payload: { tenantId: 'tenant-a' },
    });

    assert.equal(result.success, true);
    assert.equal(result.code, 'OK');
    assert.equal(result.action, 'getSystemStatus');
    assert.deepEqual(result.session, {
      currentTenantId: 'tenant-a',
      currentMembership: { tenantId: 'tenant-a', role: 'OWNER' },
      needsOnboarding: false,
    });
    assert.deepEqual(result.data, {
      scope: { tenantId: 'tenant-a' },
      scheduler: { jobs: [] },
      probes: [],
    });
    assert.deepEqual(receivedArgs.payload, { tenantId: 'tenant-a' });
    assert.equal(receivedArgs.session, fakeSession);
    assert.deepEqual(receivedArgs.wxContext, { OPENID: 'openid-1' });
  } finally {
    restore();
  }
});
