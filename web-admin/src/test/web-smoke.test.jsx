import React, { Suspense } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import AlertsPage from '../components/AlertsPage';
import AnalysisPage from '../components/AnalysisPage';
import ConfigPage from '../components/ConfigPage';
import DashboardPage from '../components/DashboardPage';
import MonitoringPage from '../components/MonitoringPage';
import OrganizationPage from '../components/OrganizationPage';
import PlatformConsolePage from '../components/PlatformConsolePage';
import SystemPage from '../components/SystemPage';

vi.mock('../services/api', () => ({
  bootstrapSpeciesAssets: vi.fn(),
  createAlert: vi.fn(),
  createFarm: vi.fn(),
  createUnit: vi.fn(),
  generateProfitSnapshot: vi.fn(),
  getAlertSummary: vi.fn(),
  getFarmReport: vi.fn(),
  getMonitorOverview: vi.fn(),
  getPlatformGovernance: vi.fn(),
  getPlatformOverview: vi.fn(),
  getPlatformTenantAuditLogs: vi.fn(),
  getProfitOverview: vi.fn(),
  getRoleDashboard: vi.fn(),
  getSystemStatus: vi.fn(),
  getTenantReport: vi.fn(),
  listAlertRules: vi.fn(),
  listAlerts: vi.fn(),
  listCostLedger: vi.fn(),
  listIndicators: vi.fn(),
  listMarketPrices: vi.fn(),
  listMembers: vi.fn(),
  listMessageDeliveryLogs: vi.fn(),
  listMetricRecords: vi.fn(),
  listStages: vi.fn(),
  listSubordinateTasks: vi.fn(),
  listTenantAuditLogs: vi.fn(),
  listTenantSpeciesConfigs: vi.fn(),
  listUnits: vi.fn(),
  removeMember: vi.fn(),
  searchUsers: vi.fn(),
  updateAlertStatus: vi.fn(),
  updateFarm: vi.fn(),
  updateMyProfile: vi.fn(),
  updateUnit: vi.fn(),
  upsertAlertRule: vi.fn(),
  upsertIndicator: vi.fn(),
  upsertMember: vi.fn(),
  upsertStage: vi.fn(),
  upsertTenantSpeciesConfig: vi.fn(),
  writeCostLedger: vi.fn(),
  writeMarketPrice: vi.fn(),
  writeMetricRecord: vi.fn(),
}));

const api = await import('../services/api');

afterEach(() => {
  vi.clearAllMocks();
  cleanup();
});

function renderWithSuspense(node) {
  return render(
    <Suspense fallback={<div>loading...</div>}>
      {node}
    </Suspense>,
  );
}

function createWorkspace() {
  return {
    tenantProfile: {
      tenant: {
        _id: 'tenant-1',
        tenantName: '牧云示范租户',
        tenantCode: 'MY-001',
        primarySpeciesCode: 'pig',
      },
      summary: {
        farmCount: 2,
      },
    },
    farms: [
      { _id: 'farm-1', farmName: '一号场', speciesCodes: ['pig'], region: '上海', managerName: '场长甲' },
      { _id: 'farm-2', farmName: '二号场', speciesCodes: ['pig'], region: '江苏', managerName: '场长乙' },
    ],
    tasks: [
      {
        _id: 'task-1',
        title: '巡检任务',
        source: 'ALERT',
        status: 'OPEN',
        assigneeOpenid: 'tech-1',
        dueAt: '2026-05-09T08:00:00.000Z',
      },
    ],
    alertSummary: {
      openCount: 3,
      highCount: 1,
    },
    profitOverview: {
      latest: {
        snapshotDate: '2026-05-08',
        estimatedProfit: 12345,
      },
    },
  };
}

function createTemplates() {
  return [
    { speciesCode: 'pig', displayName: '育肥猪' },
    { speciesCode: 'cow', displayName: '奶牛' },
  ];
}

function createTenantSession(role = 'OWNER') {
  return {
    principalId: 'owner-1',
    identityId: 'identity-owner-1',
    currentTenantId: 'tenant-1',
    currentMembership: { role },
    memberships: [
      { tenantId: 'tenant-1', role, status: 'ACTIVE' },
      { tenantId: 'tenant-2', role: 'MANAGER', status: 'ACTIVE' },
    ],
    tenants: {
      'tenant-1': { _id: 'tenant-1', tenantName: '牧云示范租户', tenantCode: 'MY-001' },
      'tenant-2': { _id: 'tenant-2', tenantName: '牧云联营租户', tenantCode: 'MY-002' },
    },
    tenantList: [
      { _id: 'tenant-1', tenantName: '牧云示范租户', tenantCode: 'MY-001' },
      { _id: 'tenant-2', tenantName: '牧云联营租户', tenantCode: 'MY-002' },
    ],
    userProfile: {
      profileCode: 'PF-001',
      identityId: 'identity-owner-1',
      displayName: '租户负责人',
      mobile: '13800000000',
    },
  };
}

describe('web-admin smoke', () => {
  it('dashboard page renders owner workspace summary', async () => {
    api.getTenantReport.mockResolvedValue({
      summary: {
        farmCount: 2,
        memberCount: 6,
        openAlertCount: 3,
        profitTotal: 32000,
      },
      profitTrend: [
        { label: '昨日利润', value: 32000 },
      ],
      farmRanking: [
        {
          farmId: 'farm-1',
          farmName: '一号场',
          latestProfit: 22000,
          openAlertCount: 2,
          highAlertCount: 1,
          latestSnapshotDate: '2026-05-08',
        },
      ],
      managerPerformance: [
        {
          memberId: 'manager-1',
          displayName: '场长甲',
          farmCount: 2,
          doneCount: 8,
          taskTotal: 10,
          completionRate: 0.8,
        },
      ],
    });

    renderWithSuspense(
      <DashboardPage
        session={createTenantSession('OWNER')}
        workspace={createWorkspace()}
        onRefresh={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByRole('heading', { name: '真实角色工作台' })).toBeInTheDocument();
    expect(screen.getByText('场区数量')).toBeInTheDocument();
    expect(screen.getByText('巡检任务')).toBeInTheDocument();
    await waitFor(() => expect(api.getTenantReport).toHaveBeenCalledWith({ tenantId: 'tenant-1' }));
  });

  it('platform console renders governance overview and audit drill-down', async () => {
    api.getPlatformOverview.mockResolvedValue({
      overview: {
        totalTenants: 4,
        totalFarms: 9,
        totalMembers: 36,
        totalOpenAlerts: 5,
        totalOpenTasks: 12,
      },
      items: [
        {
          tenant: {
            _id: 'tenant-1',
            tenantName: '牧云示范租户',
            primarySpeciesCode: 'pig',
          },
          stats: {
            memberCount: 6,
          },
          owner: {
            displayName: '租户负责人',
          },
        },
      ],
    });
    api.getPlatformGovernance.mockResolvedValue({
      overview: {
        riskyTenantCount: 1,
        ownerlessTenantCount: 0,
        inactiveMemberCount: 2,
        unrestrictedMemberCount: 1,
        auditedTenantCount: 1,
      },
      items: [
        {
          tenant: {
            _id: 'tenant-1',
            tenantName: '牧云示范租户',
          },
          stats: {
            activeMemberCount: 6,
            unrestrictedMemberCount: 1,
            latestAuditAt: '2026-05-09T08:30:00.000Z',
          },
          latestAudit: {
            summary: '停用越权成员',
            createdAt: '2026-05-09T08:30:00.000Z',
            actor: { displayName: '平台管理员' },
          },
          riskFlags: [
            { code: 'UNRESTRICTED', label: '未裁剪访问范围', tone: 'warning' },
          ],
        },
      ],
    });
    api.getPlatformTenantAuditLogs.mockResolvedValue({
      items: [
        {
          _id: 'audit-1',
          summary: '停用越权成员',
          createdAt: '2026-05-09T08:30:00.000Z',
          actor: { displayName: '平台管理员' },
          target: { displayName: '成员甲' },
        },
      ],
    });

    renderWithSuspense(
      <PlatformConsolePage
        session={{
          principalId: 'platform-owner',
          currentTenantId: 'tenant-1',
          platformAccess: { enabled: true, role: 'OWNER', scope: 'ALL', displayName: '平台管理员' },
        }}
        onSwitchTenant={() => {}}
      />,
    );

    expect(await screen.findByRole('heading', { name: '平台运营总台已升级为跨租户权限治理台' })).toBeInTheDocument();
    expect(screen.getByText('租户运行矩阵')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 4, name: '牧云示范租户' })).toBeInTheDocument();
    await waitFor(() => expect(api.getPlatformOverview).toHaveBeenCalled());
    await waitFor(() => expect(api.getPlatformGovernance).toHaveBeenCalled());
    await waitFor(() => expect(api.getPlatformTenantAuditLogs).toHaveBeenCalledWith({ tenantId: 'tenant-1', limit: 10 }));
  });

  it('system page renders scheduler summary and freshness probes', async () => {
    api.getMonitorOverview.mockResolvedValue({
      summary: {
        activeUnitCount: 12,
        quantityTotal: 3450,
        openAlertCount: 2,
      },
      units: [
        {
          _id: 'unit-1',
          unitName: '一号栏位',
          stageCode: 'GROWTH',
          healthStatus: 'NORMAL',
        },
      ],
      latestMetrics: [],
    });
    api.listMetricRecords.mockResolvedValue({
      items: [
        {
          _id: 'metric-1',
          unitId: 'unit-1',
          indicatorCode: 'temp',
          speciesCode: 'pig',
          value: 36.5,
          source: 'sensor',
          ts: '2026-05-09T08:00:00.000Z',
        },
      ],
    });
    api.listTenantAuditLogs.mockResolvedValue({
      items: [
        {
          _id: 'audit-1',
          summary: '恢复成员权限',
          createdAt: '2026-05-09T08:10:00.000Z',
          actor: { displayName: '租户 OWNER' },
          target: { displayName: '成员乙' },
        },
      ],
    });
    api.listMessageDeliveryLogs.mockResolvedValue({
      items: [
        {
          _id: 'delivery-1',
          status: 'SUCCESS',
          channel: 'sms',
          receiverOpenid: 'user-1',
          deliveredAt: '2026-05-09T08:20:00.000Z',
        },
      ],
    });
    api.getSystemStatus.mockResolvedValue({
      scope: {
        tenantId: 'tenant-1',
        role: 'MANAGER',
        accessMode: 'TENANT_READONLY',
      },
      scheduler: {
        latestRunAll: {
          finishedAt: '2026-05-09T08:30:00.000Z',
          jobCount: 6,
          failureCount: 0,
        },
        jobs: [
          {
            jobName: 'aggregateMetrics',
            label: '指标聚合',
            status: 'SUCCESS',
            finishedAt: '2026-05-09T08:30:00.000Z',
            durationMs: 980,
            detail: '最近一次执行成功',
          },
        ],
      },
      probes: [
        {
          key: 'metric_records',
          label: '指标录数',
          status: 'HEALTHY',
          source: 'metric_records',
          freshnessText: '5 分钟前',
          detail: '指标录数在阈值内',
        },
      ],
    });

    renderWithSuspense(
      <SystemPage
        session={createTenantSession('MANAGER')}
        workspace={createWorkspace()}
        onRefresh={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByRole('heading', { name: '系统页已升级为真实接线 + 运行摘要页' })).toBeInTheDocument();
    expect(screen.getByText('最近调度执行摘要')).toBeInTheDocument();
    expect(screen.getByText('关键数据新鲜度')).toBeInTheDocument();
    expect(screen.getByText('最近一次执行成功')).toBeInTheDocument();
    await waitFor(() => expect(api.getSystemStatus).toHaveBeenCalledWith({ tenantId: 'tenant-1' }));
  });

  it('organization page renders member governance and self-profile panels', async () => {
    api.listMembers.mockResolvedValue({
      items: [
        {
          _id: 'member-1',
          displayName: '租户负责人',
          identityId: 'identity-owner-1',
          role: 'OWNER',
          status: 'ACTIVE',
          farmIds: ['farm-1'],
          unitIds: ['unit-1'],
          updatedAt: '2026-05-09T08:12:00.000Z',
        },
      ],
    });
    api.listUnits.mockResolvedValue({
      items: [
        {
          _id: 'unit-1',
          unitName: '一号栏位',
          unitCode: 'U-001',
          farmId: 'farm-1',
        },
      ],
    });
    api.listTenantAuditLogs.mockResolvedValue({
      items: [
        {
          _id: 'audit-1',
          summary: '新增成员',
          createdAt: '2026-05-09T08:10:00.000Z',
          actor: { displayName: '租户负责人' },
          target: { displayName: '技术员甲' },
        },
      ],
    });

    renderWithSuspense(
      <OrganizationPage
        session={createTenantSession('OWNER')}
        workspace={createWorkspace()}
        onRefresh={() => Promise.resolve()}
        onSwitchTenant={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByRole('heading', { level: 4, name: '把租户切换、成员授权和角色分配收口到同一页' })).toBeInTheDocument();
    expect(screen.getByText('成员、角色与授权范围')).toBeInTheDocument();
    expect(screen.getByText('先维护自己的加入资料，再让租户 OWNER 搜索你')).toBeInTheDocument();
    await waitFor(() => expect(api.listMembers).toHaveBeenCalledWith('tenant-1'));
    await waitFor(() => expect(api.listTenantAuditLogs).toHaveBeenCalledWith({ tenantId: 'tenant-1', limit: 12 }));
  });

  it('alerts page renders live alert queue and manual create panel', async () => {
    api.getAlertSummary.mockResolvedValue({
      summary: {
        openCount: 4,
        highCount: 2,
        closedCount: 1,
        manualCount: 1,
        ruleCount: 3,
      },
    });
    api.listAlertRules.mockResolvedValue({
      items: [
        {
          _id: 'rule-1',
          ruleName: '高温告警',
          severity: 'HIGH',
          speciesCode: 'pig',
        },
      ],
    });
    api.listUnits.mockResolvedValue({
      items: [
        {
          _id: 'unit-1',
          unitName: '一号栏位',
          farmId: 'farm-1',
          speciesCode: 'pig',
        },
      ],
    });
    api.listAlerts.mockResolvedValue({
      items: [
        {
          _id: 'alert-1',
          title: '体温异常',
          message: '连续 10 分钟高于阈值',
          severity: 'HIGH',
          status: 'OPEN',
          farmId: 'farm-1',
          unitId: 'unit-1',
          speciesCode: 'pig',
          source: 'rule',
          ruleId: 'rule-1',
          latestMetricValue: 40.2,
          latestMetricAt: '2026-05-09T08:25:00.000Z',
          metricSource: 'device',
          notifyRoles: ['OWNER', 'MANAGER'],
        },
      ],
    });

    renderWithSuspense(
      <AlertsPage
        session={createTenantSession('OWNER')}
        workspace={createWorkspace()}
        templates={createTemplates()}
        onRefresh={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByRole('heading', { level: 4, name: '真实预警列表与闭环操作' })).toBeInTheDocument();
    expect(screen.getByText('高风险预警')).toBeInTheDocument();
    expect(screen.getByText('体温异常')).toBeInTheDocument();
    await waitFor(() => expect(api.getAlertSummary).toHaveBeenCalledWith({ tenantId: 'tenant-1', farmId: undefined }));
    await waitFor(() => expect(api.listAlerts).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-1', status: 'OPEN', limit: 100 })));
  });

  it('monitoring page renders live monitor overview and recent records', async () => {
    api.listTenantSpeciesConfigs.mockResolvedValue({
      items: [
        {
          _id: 'species-config-1',
          speciesCode: 'pig',
          displayName: '育肥猪',
          enabled: true,
          farmIds: ['farm-1'],
        },
      ],
    });
    api.getMonitorOverview.mockResolvedValue({
      summary: {
        activeUnitCount: 1,
        quantityTotal: 120,
        openAlertCount: 2,
      },
      units: [
        {
          _id: 'unit-1',
          unitName: '一号栏位',
          farmId: 'farm-1',
          speciesCode: 'pig',
          stageCode: 'growth',
          healthStatus: 'NORMAL',
        },
      ],
      latestMetrics: [
        {
          _id: 'latest-1',
          unitId: 'unit-1',
          farmId: 'farm-1',
          indicatorCode: 'temp',
          speciesCode: 'pig',
          value: 36.8,
          source: 'device',
          ts: '2026-05-09T08:00:00.000Z',
        },
      ],
    });
    api.listIndicators.mockResolvedValue({
      items: [
        {
          _id: 'indicator-1',
          speciesCode: 'pig',
          indicatorCode: 'temp',
          indicatorName: '舍温',
          groupCode: 'environment',
          unit: '℃',
        },
      ],
    });
    api.listMetricRecords.mockResolvedValue({
      items: [
        {
          _id: 'metric-1',
          unitId: 'unit-1',
          farmId: 'farm-1',
          indicatorCode: 'temp',
          speciesCode: 'pig',
          stageCode: 'growth',
          value: 36.5,
          source: 'manual',
          ts: '2026-05-09T08:10:00.000Z',
        },
      ],
    });

    renderWithSuspense(
      <MonitoringPage
        session={createTenantSession('OWNER')}
        workspace={createWorkspace()}
        templates={createTemplates()}
        onRefresh={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByRole('heading', { level: 4, name: '监测总览与实时录数' })).toBeInTheDocument();
    expect(screen.getByText('开放预警')).toBeInTheDocument();
    expect(screen.getByText('一号栏位')).toBeInTheDocument();
    await waitFor(() => expect(api.getMonitorOverview).toHaveBeenCalledWith({ tenantId: 'tenant-1', farmId: 'farm-1' }));
    await waitFor(() => expect(api.listMetricRecords).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-1', farmId: 'farm-1', speciesCode: 'pig', limit: 50 })));
  });

  it('analysis page renders profit snapshot and operating ledgers', async () => {
    api.listTenantSpeciesConfigs.mockResolvedValue({
      items: [
        {
          _id: 'species-config-1',
          speciesCode: 'pig',
          displayName: '育肥猪',
          enabled: true,
          farmIds: ['farm-1'],
        },
      ],
    });
    api.getProfitOverview.mockResolvedValue({
      latest: {
        _id: 'profit-1',
        snapshotDate: '2026-05-08',
        speciesCode: 'pig',
        estimatedProfit: 18888,
        costTotal: 8000,
        revenueTotal: 26888,
      },
      items: [
        {
          _id: 'profit-1',
          snapshotDate: '2026-05-08',
          speciesCode: 'pig',
          estimatedProfit: 18888,
          costTotal: 8000,
          revenueTotal: 26888,
        },
      ],
    });
    api.listCostLedger.mockResolvedValue({
      items: [
        {
          _id: 'cost-1',
          farmId: 'farm-1',
          speciesCode: 'pig',
          costType: 'feed',
          amount: 3200,
          bizDate: '2026-05-08',
        },
      ],
    });
    api.listMarketPrices.mockResolvedValue({
      items: [
        {
          _id: 'price-1',
          speciesCode: 'pig',
          priceDate: '2026-05-08',
          price: 18.6,
          source: 'manual',
          marketScope: 'TENANT',
        },
      ],
    });

    renderWithSuspense(
      <AnalysisPage
        session={createTenantSession('OWNER')}
        workspace={createWorkspace()}
        templates={createTemplates()}
        onRefresh={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByRole('heading', { level: 4, name: '真实经营分析数据' })).toBeInTheDocument();
    expect(screen.getByText('最近利润快照')).toBeInTheDocument();
    expect(screen.getByText('人工录入')).toBeInTheDocument();
    await waitFor(() => expect(api.getProfitOverview).toHaveBeenCalledWith({ tenantId: 'tenant-1', farmId: 'farm-1', speciesCode: 'pig', limit: 20 }));
    await waitFor(() => expect(api.listCostLedger).toHaveBeenCalledWith({ tenantId: 'tenant-1', farmId: 'farm-1', speciesCode: 'pig', limit: 30 }));
  });

  it('config page renders master data and species configuration panels', async () => {
    api.listTenantSpeciesConfigs.mockResolvedValue({
      items: [
        {
          _id: 'species-config-1',
          speciesCode: 'pig',
          displayName: '育肥猪',
          enabled: true,
          farmIds: ['farm-1'],
          stageCodes: ['growth'],
          indicatorCodes: ['temp'],
          config: {},
        },
      ],
    });
    api.listUnits.mockResolvedValue({
      items: [
        {
          _id: 'unit-1',
          unitName: '一号栏位',
          speciesCode: 'pig',
          stageCode: 'growth',
          quantity: 120,
          status: 'ACTIVE',
        },
      ],
    });
    api.listIndicators.mockResolvedValue({
      items: [
        {
          _id: 'indicator-1',
          speciesCode: 'pig',
          indicatorCode: 'temp',
          indicatorName: '舍温',
          groupCode: 'environment',
          unit: '℃',
        },
      ],
    });
    api.listStages.mockResolvedValue({
      items: [
        {
          _id: 'stage-1',
          speciesCode: 'pig',
          stageCode: 'growth',
          stageName: '育肥',
          sortOrder: 10,
        },
      ],
    });
    api.listAlertRules.mockResolvedValue({
      items: [
        {
          _id: 'rule-1',
          speciesCode: 'pig',
          ruleCode: 'TEMP_HIGH',
          ruleName: '高温告警',
          severity: 'HIGH',
          enabled: true,
          condition: {
            indicatorCode: 'temp',
            operator: 'GT',
            thresholdValue: 38,
          },
        },
      ],
    });

    renderWithSuspense(
      <ConfigPage
        session={createTenantSession('OWNER')}
        workspace={createWorkspace()}
        templates={createTemplates()}
        onRefresh={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByRole('heading', { level: 4, name: '主数据、物种能力包与规则' })).toBeInTheDocument();
    expect(screen.getByText('当前场区资料')).toBeInTheDocument();
    expect(screen.getByText('当前物种配置')).toBeInTheDocument();
    await waitFor(() => expect(api.listTenantSpeciesConfigs).toHaveBeenCalledWith('tenant-1'));
    await waitFor(() => expect(api.listUnits).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-1', farmId: 'farm-1', limit: 200 })));
  });
});
