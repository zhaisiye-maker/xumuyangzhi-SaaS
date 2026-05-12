const { cloud } = require('./lib/db');
const { buildSession, toClientSession } = require('./lib/auth');

const { AppError, assert } = require('./lib/validator');
const tenantHandlers = require('./handlers/tenant');
const farmHandlers = require('./handlers/farm');
const speciesHandlers = require('./handlers/species');
const metricHandlers = require('./handlers/metrics');
const alertHandlers = require('./handlers/alerts');
const analysisHandlers = require('./handlers/analysis');
const reportingHandlers = require('./handlers/reporting');
const aiHandlers = require('./handlers/ai');
const messageHandlers = require('./handlers/message');
const systemHandlers = require('./handlers/system');

const ACTIONS = {
  getSession: ({ session }) => toClientSession(session),

  createTenant: tenantHandlers.createTenant,

  listTenants: tenantHandlers.listTenants,
  switchTenant: tenantHandlers.switchTenant,
  getTenantProfile: tenantHandlers.getTenantProfile,
  updateTenantProfile: tenantHandlers.updateTenantProfile,
  searchUsers: tenantHandlers.searchUsers,
  updateMyProfile: tenantHandlers.updateMyProfile,
  listTenantAuditLogs: tenantHandlers.listTenantAuditLogs,
  getPlatformTenantAuditLogs: tenantHandlers.getPlatformTenantAuditLogs,
  getPlatformGovernance: tenantHandlers.getPlatformGovernance,
  listMembers: tenantHandlers.listMembers,
  upsertMember: tenantHandlers.upsertMember,
  removeMember: tenantHandlers.removeMember,
  listMyTasks: tenantHandlers.listMyTasks,
  updateMyTaskStatus: tenantHandlers.updateMyTaskStatus,


  listFarms: farmHandlers.listFarms,
  createFarm: farmHandlers.createFarm,
  updateFarm: farmHandlers.updateFarm,
  listUnits: farmHandlers.listUnits,
  createUnit: farmHandlers.createUnit,
  updateUnit: farmHandlers.updateUnit,
  removeUnit: farmHandlers.removeUnit,

  listSpeciesTemplates: speciesHandlers.listSpeciesTemplates,
  listTenantSpeciesConfigs: speciesHandlers.listTenantSpeciesConfigs,
  upsertTenantSpeciesConfig: speciesHandlers.upsertTenantSpeciesConfig,
  listIndicators: speciesHandlers.listIndicators,
  upsertIndicator: speciesHandlers.upsertIndicator,
  listStages: speciesHandlers.listStages,
  upsertStage: speciesHandlers.upsertStage,
  listAlertRules: speciesHandlers.listAlertRules,
  upsertAlertRule: speciesHandlers.upsertAlertRule,
  bootstrapSpeciesAssets: speciesHandlers.bootstrapSpeciesAssets,

  writeMetricRecord: metricHandlers.writeMetricRecord,

  listMetricRecords: metricHandlers.listMetricRecords,
  getMonitorOverview: metricHandlers.getMonitorOverview,

  listAlerts: alertHandlers.listAlerts,
  createAlert: alertHandlers.createAlert,
  updateAlertStatus: alertHandlers.updateAlertStatus,
  getAlertSummary: alertHandlers.getAlertSummary,

  writeCostLedger: analysisHandlers.writeCostLedger,
  listCostLedger: analysisHandlers.listCostLedger,
  writeMarketPrice: analysisHandlers.writeMarketPrice,
  listMarketPrices: analysisHandlers.listMarketPrices,
  writeProfitSnapshot: analysisHandlers.writeProfitSnapshot,
  generateProfitSnapshot: analysisHandlers.generateProfitSnapshot,
  getProfitOverview: analysisHandlers.getProfitOverview,

  getRoleDashboard: reportingHandlers.getRoleDashboard,
  getFarmReport: reportingHandlers.getFarmReport,
  getTenantReport: reportingHandlers.getTenantReport,
  listSubordinateMetrics: reportingHandlers.listSubordinateMetrics,
  listSubordinateTasks: reportingHandlers.listSubordinateTasks,
  listReportSnapshots: reportingHandlers.listReportSnapshots,

  getDecisionContext: aiHandlers.getDecisionContext,
  generateDecisionAdvice: aiHandlers.generateDecisionAdvice,
  listAiAdviceRecords: aiHandlers.listAiAdviceRecords,

  getMessageCenter: messageHandlers.getMessageCenter,
  upsertMessageBinding: messageHandlers.upsertMessageBinding,
  listNotificationRules: messageHandlers.listNotificationRules,
  upsertNotificationRule: messageHandlers.upsertNotificationRule,
  seedNotificationRules: messageHandlers.seedNotificationRules,
  markMessageRead: messageHandlers.markMessageRead,
  listMessageDeliveryLogs: messageHandlers.listMessageDeliveryLogs,

  getPlatformOverview: tenantHandlers.getPlatformOverview,
  getSystemStatus: systemHandlers.getSystemStatus,
};



exports.main = async (event = {}, context = {}) => {
  try {
    const action = event.action;
    assert(action, 'BAD_REQUEST', '缺少 action');

    const handler = ACTIONS[action];
    assert(handler, 'BAD_REQUEST', `不支持的 action: ${action}`);

    const wxContext = cloud.getWXContext();
    const session = await buildSession(wxContext);
    const data = await handler({
      payload: event.payload || {},
      session,
      event,
      context,
      wxContext,
    });

    return {
      success: true,
      code: 'OK',
      action,
      session: {
        currentTenantId: session.currentTenantId,
        currentMembership: session.currentMembership,
        needsOnboarding: session.needsOnboarding,
      },
      data,
    };
  } catch (error) {
    console.error('bff error', error);
    if (error instanceof AppError) {
      return {
        success: false,
        code: error.code,
        message: error.message,
        details: error.details || null,
      };
    }

    return {
      success: false,
      code: 'INTERNAL_ERROR',
      message: error.message || '服务异常',
    };
  }
};
