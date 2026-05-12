const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { loadWithMocks } = require('../helpers/module-mocks');
const { AppError } = require('../../cloudfunctions/bff/lib/validator');

const alertsModulePath = path.join(__dirname, '../../cloudfunctions/bff/handlers/alerts');

function buildSession(overrides = {}) {
  return {
    openid: 'owner-openid',
    memberships: [
      {
        tenantId: 'tenant-a',
        role: 'OWNER',
        status: 'ACTIVE',
        farmIds: [],
        unitIds: [],
      },
    ],
    ...overrides,
  };
}

test('listAlerts 会透传 source 与 ruleId 并按可见单元裁剪', async () => {
  const listCalls = [];
  const { module: alerts, restore } = loadWithMocks(alertsModulePath, {
    '../lib/db': {
      COLLECTIONS: { alerts: 'alerts' },
      addDoc: async () => null,
      countDocs: async () => 0,
      listAllDocs: async () => [],
      listDocs: async (collection, where) => {
        listCalls.push({ collection, where });
        return [
          { _id: 'alert-visible', unitId: 'unit-a', source: 'rule', ruleId: 'rule-1', status: 'OPEN' },
          { _id: 'alert-hidden', unitId: 'unit-b', source: 'rule', ruleId: 'rule-1', status: 'OPEN' },
        ];
      },
      safeGet: async () => null,
      updateDoc: async () => ({}),
    },
    '../lib/tenant-guard': {
      ensureRole: () => ({ role: 'TECHNICIAN', tenantId: 'tenant-a', unitIds: ['unit-a'] }),
      ensureTenantReadAccess: () => ({ role: 'TECHNICIAN', tenantId: 'tenant-a', unitIds: ['unit-a'] }),
      ensureFarmScope: () => true,
      ensureUnitScope: () => true,
    },
  });

  try {
    const result = await alerts.listAlerts({
      session: buildSession({
        memberships: [{ tenantId: 'tenant-a', role: 'TECHNICIAN', status: 'ACTIVE', farmIds: ['farm-a'], unitIds: ['unit-a'] }],
      }),
      payload: { tenantId: 'tenant-a', farmId: 'farm-a', source: 'rule', ruleId: 'rule-1' },
    });

    assert.equal(listCalls.length, 1);
    assert.deepEqual(listCalls[0].where, {
      tenantId: 'tenant-a',
      farmId: 'farm-a',
      source: 'rule',
      ruleId: 'rule-1',
    });
    assert.deepEqual(result.items, [
      { _id: 'alert-visible', unitId: 'unit-a', source: 'rule', ruleId: 'rule-1', status: 'OPEN' },
    ]);
  } finally {
    restore();
  }
});

test('createAlert 会写入标准化预警并同步生成任务', async () => {
  const addCalls = [];
  const taskCalls = [];
  const { module: alerts, restore } = loadWithMocks(alertsModulePath, {
    '../lib/db': {
      COLLECTIONS: { alerts: 'alerts' },
      addDoc: async (collection, payload) => {
        addCalls.push({ collection, payload });
        return { _id: 'alert-1', ...payload };
      },
      countDocs: async () => 0,
      listAllDocs: async () => [],
      listDocs: async () => [],
      safeGet: async () => null,
      updateDoc: async () => ({}),
    },
    '../lib/task-center': {
      upsertAlertTask: async (alert) => {
        taskCalls.push(alert);
        return { _id: 'task-1', alertId: alert._id };
      },
      completeAlertTask: async () => null,
    },
  });

  try {
    const result = await alerts.createAlert({
      session: buildSession(),
      payload: {
        tenantId: 'tenant-a',
        farmId: 'farm-a',
        unitId: 'unit-a',
        title: '  高温预警  ',
        message: '  圈舍温度偏高  ',
        severity: 'high',
        notifyRoles: ['MANAGER', '', 'TECHNICIAN'],
        source: 'manual',
      },
    });

    assert.equal(addCalls.length, 1);
    assert.equal(addCalls[0].collection, 'alerts');
    assert.equal(addCalls[0].payload.title, '高温预警');
    assert.equal(addCalls[0].payload.message, '圈舍温度偏高');
    assert.equal(addCalls[0].payload.createdBy, 'owner-openid');
    assert.deepEqual(addCalls[0].payload.notifyRoles, ['MANAGER', 'TECHNICIAN']);
    assert.equal(taskCalls.length, 1);
    assert.equal(taskCalls[0]._id, 'alert-1');
    assert.equal(result.alert._id, 'alert-1');
    assert.equal(result.task.alertId, 'alert-1');
  } finally {
    restore();
  }
});

test('getAlertSummary 在受 unit scope 约束时走全量扫描并按可见单元汇总', async () => {
  const listAllCalls = [];
  const countCalls = [];
  const { module: alerts, restore } = loadWithMocks(alertsModulePath, {
    '../lib/db': {
      COLLECTIONS: { alerts: 'alerts' },
      addDoc: async () => null,
      countDocs: async (collection, where) => {
        countCalls.push({ collection, where });
        return 0;
      },
      listAllDocs: async (collection, where) => {
        listAllCalls.push({ collection, where });
        return [
          { _id: '1', unitId: 'unit-a', status: 'OPEN', severity: 'HIGH', source: 'rule' },
          { _id: '2', unitId: 'unit-a', status: 'OPEN', severity: 'LOW', source: 'manual' },
          { _id: '3', unitId: 'unit-a', status: 'CLOSED', severity: 'LOW', source: 'manual' },
          { _id: '4', unitId: 'unit-b', status: 'OPEN', severity: 'HIGH', source: 'rule' },
        ];
      },
      listDocs: async () => [],
      safeGet: async () => null,
      updateDoc: async () => ({}),
    },
    '../lib/tenant-guard': {
      ensureRole: () => ({ role: 'TECHNICIAN', tenantId: 'tenant-a', unitIds: ['unit-a'] }),
      ensureTenantReadAccess: () => ({ role: 'TECHNICIAN', tenantId: 'tenant-a', unitIds: ['unit-a'] }),
      ensureFarmScope: () => true,
      ensureUnitScope: () => true,
    },
  });

  try {
    const result = await alerts.getAlertSummary({
      session: buildSession({
        memberships: [{ tenantId: 'tenant-a', role: 'TECHNICIAN', status: 'ACTIVE', farmIds: ['farm-a'], unitIds: ['unit-a'] }],
      }),
      payload: { tenantId: 'tenant-a', farmId: 'farm-a' },
    });

    assert.equal(listAllCalls.length, 1);
    assert.equal(countCalls.length, 0);
    assert.deepEqual(result.summary, {
      openCount: 2,
      highCount: 1,
      closedCount: 1,
      manualCount: 1,
      ruleCount: 1,
    });
  } finally {
    restore();
  }
});

test('getAlertSummary 在 owner 视角下直接走 countDocs 聚合', async () => {
  const countCalls = [];
  const { module: alerts, restore } = loadWithMocks(alertsModulePath, {
    '../lib/db': {
      COLLECTIONS: { alerts: 'alerts' },
      addDoc: async () => null,
      countDocs: async (collection, where) => {
        countCalls.push({ collection, where });
        if (where.status === 'OPEN' && where.severity === 'HIGH') {
          return 2;
        }
        if (where.status === 'OPEN' && where.source === 'manual') {
          return 1;
        }
        if (where.status === 'OPEN' && where.source === 'rule') {
          return 4;
        }
        if (where.status === 'OPEN') {
          return 5;
        }
        if (where.status === 'CLOSED') {
          return 3;
        }
        return 0;
      },
      listAllDocs: async () => {
        throw new Error('owner summary 不应走 listAllDocs');
      },
      listDocs: async () => [],
      safeGet: async () => null,
      updateDoc: async () => ({}),
    },
    '../lib/tenant-guard': {
      ensureRole: () => ({ role: 'OWNER', tenantId: 'tenant-a', unitIds: [] }),
      ensureTenantReadAccess: () => ({ role: 'OWNER', tenantId: 'tenant-a', unitIds: [] }),
      ensureFarmScope: () => true,
      ensureUnitScope: () => true,
    },
  });

  try {
    const result = await alerts.getAlertSummary({
      session: buildSession(),
      payload: { tenantId: 'tenant-a' },
    });

    assert.equal(countCalls.length, 5);
    assert.deepEqual(result.summary, {
      openCount: 5,
      highCount: 2,
      closedCount: 3,
      manualCount: 1,
      ruleCount: 4,
    });
  } finally {
    restore();
  }
});

test('createAlert 在缺少必要字段时返回 BAD_REQUEST', async () => {
  const { module: alerts, restore } = loadWithMocks(alertsModulePath, {
    '../lib/db': {
      COLLECTIONS: { alerts: 'alerts' },
      addDoc: async () => null,
      countDocs: async () => 0,
      listAllDocs: async () => [],
      listDocs: async () => [],
      safeGet: async () => null,
      updateDoc: async () => ({}),
    },
    '../lib/task-center': {
      upsertAlertTask: async () => null,
      completeAlertTask: async () => null,
    },
  });

  try {
    await assert.rejects(
      () => alerts.createAlert({
        session: buildSession(),
        payload: { tenantId: 'tenant-a', farmId: 'farm-a', unitId: 'unit-a' },
      }),
      (error) => error instanceof AppError && error.code === 'BAD_REQUEST' && /title/.test(error.message),
    );
  } finally {
    restore();
  }
});
