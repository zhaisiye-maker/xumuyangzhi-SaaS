const { COLLECTIONS, addDoc, listDocs, safeGet, updateDoc } = require('../lib/db');
const { ensureRole } = require('../lib/tenant-guard');
const { assert, normalizeArray, pickPagination, pickSort, requireFields, sanitizeText } = require('../lib/validator');
const { getSpeciesPreset } = require('../lib/species-presets');

async function listSpeciesTemplates({ payload }) {
  const where = {};
  if (payload.status) {
    where.status = payload.status;
  }
  if (payload.category) {
    where.category = payload.category;
  }

  const items = await listDocs(COLLECTIONS.speciesTemplates, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'updatedAt', 'desc'),
  });
  return { items };
}

async function listTenantSpeciesConfigs({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'TECHNICIAN', payload.tenantId);
  const items = await listDocs(COLLECTIONS.tenantSpeciesConfigs, { tenantId: payload.tenantId }, {
    ...pickPagination(payload),
    ...pickSort(payload, 'updatedAt', 'desc'),
  });
  return { items };
}

async function upsertTenantSpeciesConfig({ session, payload }) {
  requireFields(payload, ['tenantId', 'speciesCode']);
  ensureRole(session, 'MANAGER', payload.tenantId);

  const existing = await listDocs(COLLECTIONS.tenantSpeciesConfigs, {
    tenantId: payload.tenantId,
    speciesCode: payload.speciesCode,
  }, { limit: 1 });

  const patch = {
    displayName: sanitizeText(payload.displayName, payload.speciesCode),
    enabled: payload.enabled !== false,
    farmIds: normalizeArray(payload.farmIds),
    stageCodes: normalizeArray(payload.stageCodes),
    indicatorCodes: normalizeArray(payload.indicatorCodes),
    config: payload.config || {},
  };

  if (existing[0]) {
    await updateDoc(COLLECTIONS.tenantSpeciesConfigs, existing[0]._id, patch);
    return { config: await safeGet(COLLECTIONS.tenantSpeciesConfigs, existing[0]._id) };
  }

  const config = await addDoc(COLLECTIONS.tenantSpeciesConfigs, {
    tenantId: payload.tenantId,
    speciesCode: payload.speciesCode,
    ...patch,
    createdBy: session.openid,
  });

  return { config };
}

async function listIndicators({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'TECHNICIAN', payload.tenantId);
  const where = { tenantId: payload.tenantId };
  if (payload.speciesCode) {
    where.speciesCode = payload.speciesCode;
  }
  if (payload.groupCode) {
    where.groupCode = payload.groupCode;
  }

  const items = await listDocs(COLLECTIONS.indicatorDefinitions, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'updatedAt', 'desc'),
  });
  return { items };
}

async function upsertIndicator({ session, payload }) {
  requireFields(payload, ['tenantId', 'speciesCode', 'indicatorCode', 'indicatorName']);
  ensureRole(session, 'MANAGER', payload.tenantId);

  const existing = await listDocs(COLLECTIONS.indicatorDefinitions, {
    tenantId: payload.tenantId,
    speciesCode: payload.speciesCode,
    indicatorCode: payload.indicatorCode,
  }, { limit: 1 });

  const patch = {
    tenantId: payload.tenantId,
    speciesCode: payload.speciesCode,
    indicatorCode: payload.indicatorCode,
    indicatorName: sanitizeText(payload.indicatorName),
    groupCode: sanitizeText(payload.groupCode, 'environment'),
    dataType: sanitizeText(payload.dataType, 'number'),
    unit: sanitizeText(payload.unit),
    enumOptions: normalizeArray(payload.enumOptions),
    threshold: payload.threshold || {},
    chartType: sanitizeText(payload.chartType, 'line'),
    enabled: payload.enabled !== false,
  };

  if (existing[0]) {
    await updateDoc(COLLECTIONS.indicatorDefinitions, existing[0]._id, patch);
    return { indicator: await safeGet(COLLECTIONS.indicatorDefinitions, existing[0]._id) };
  }

  const indicator = await addDoc(COLLECTIONS.indicatorDefinitions, {
    ...patch,
    createdBy: session.openid,
  });
  return { indicator };
}

async function listStages({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'TECHNICIAN', payload.tenantId);
  const where = { tenantId: payload.tenantId };
  if (payload.speciesCode) {
    where.speciesCode = payload.speciesCode;
  }
  const items = await listDocs(COLLECTIONS.stageDefinitions, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'sortOrder', 'asc'),
  });
  return { items };
}

async function upsertStage({ session, payload }) {
  requireFields(payload, ['tenantId', 'speciesCode', 'stageCode', 'stageName']);
  ensureRole(session, 'MANAGER', payload.tenantId);

  const existing = await listDocs(COLLECTIONS.stageDefinitions, {
    tenantId: payload.tenantId,
    speciesCode: payload.speciesCode,
    stageCode: payload.stageCode,
  }, { limit: 1 });

  const patch = {
    tenantId: payload.tenantId,
    speciesCode: payload.speciesCode,
    stageCode: payload.stageCode,
    stageName: sanitizeText(payload.stageName),
    sortOrder: Number(payload.sortOrder) || 0,
    dayRange: payload.dayRange || {},
    threshold: payload.threshold || {},
    enabled: payload.enabled !== false,
  };

  if (existing[0]) {
    await updateDoc(COLLECTIONS.stageDefinitions, existing[0]._id, patch);
    return { stage: await safeGet(COLLECTIONS.stageDefinitions, existing[0]._id) };
  }

  const stage = await addDoc(COLLECTIONS.stageDefinitions, {
    ...patch,
    createdBy: session.openid,
  });
  return { stage };
}

async function listAlertRules({ session, payload }) {
  requireFields(payload, ['tenantId']);
  ensureRole(session, 'TECHNICIAN', payload.tenantId);
  const where = { tenantId: payload.tenantId };
  if (payload.farmId) {
    where.farmId = payload.farmId;
  }
  const items = await listDocs(COLLECTIONS.alertRules, where, {
    ...pickPagination(payload),
    ...pickSort(payload, 'updatedAt', 'desc'),
  });
  return { items };
}

async function upsertAlertRule({ session, payload }) {
  requireFields(payload, ['tenantId', 'ruleCode', 'ruleName']);
  ensureRole(session, 'MANAGER', payload.tenantId);

  const existing = await listDocs(COLLECTIONS.alertRules, {
    tenantId: payload.tenantId,
    ruleCode: payload.ruleCode,
  }, { limit: 1 });

  const patch = {
    tenantId: payload.tenantId,
    farmId: payload.farmId || '',
    speciesCode: sanitizeText(payload.speciesCode),
    ruleCode: payload.ruleCode,
    ruleName: sanitizeText(payload.ruleName),
    severity: sanitizeText(payload.severity, 'MEDIUM'),
    enabled: payload.enabled !== false,
    condition: payload.condition || {},
    suggestion: sanitizeText(payload.suggestion),
    notifyRoles: normalizeArray(payload.notifyRoles),
  };

  if (existing[0]) {
    await updateDoc(COLLECTIONS.alertRules, existing[0]._id, patch);
    return { rule: await safeGet(COLLECTIONS.alertRules, existing[0]._id) };
  }

  const rule = await addDoc(COLLECTIONS.alertRules, {
    ...patch,
    createdBy: session.openid,
  });
  return { rule };
}

async function bootstrapSpeciesAssets({ session, payload }) {
  requireFields(payload, ['tenantId', 'speciesCode']);
  ensureRole(session, 'MANAGER', payload.tenantId);

  const speciesCode = sanitizeText(payload.speciesCode);
  const templateList = await listDocs(COLLECTIONS.speciesTemplates, { speciesCode }, { limit: 1 });
  const template = templateList[0] || null;
  const preset = getSpeciesPreset(speciesCode);

  assert(template || preset, 'NOT_FOUND', '未找到对应物种模板');

  const indicatorSeed = (preset && preset.indicators) || [];
  const stageSeed = (preset && preset.stages) || [];
  const ruleSeed = (preset && preset.rules) || [];
  const farmIds = normalizeArray(payload.farmId);
  const configExisting = await listDocs(COLLECTIONS.tenantSpeciesConfigs, {
    tenantId: payload.tenantId,
    speciesCode,
  }, { limit: 1 });

  const mergedFarmIds = Array.from(new Set([
    ...normalizeArray((configExisting[0] || {}).farmIds),
    ...farmIds,
  ]));
  const displayName = sanitizeText(
    payload.displayName,
    (template && template.displayName) || (preset && preset.displayName) || speciesCode,
  );

  let config;
  if (configExisting[0]) {
    await updateDoc(COLLECTIONS.tenantSpeciesConfigs, configExisting[0]._id, {
      displayName,
      enabled: true,
      farmIds: mergedFarmIds,
      stageCodes: stageSeed.map((item) => item.stageCode),
      indicatorCodes: indicatorSeed.map((item) => item.indicatorCode),
      config: {
        templateId: template ? template._id : '',
        source: 'preset',
      },
    });
    config = await safeGet(COLLECTIONS.tenantSpeciesConfigs, configExisting[0]._id);
  } else {
    config = await addDoc(COLLECTIONS.tenantSpeciesConfigs, {
      tenantId: payload.tenantId,
      speciesCode,
      displayName,
      enabled: true,
      farmIds: mergedFarmIds,
      stageCodes: stageSeed.map((item) => item.stageCode),
      indicatorCodes: indicatorSeed.map((item) => item.indicatorCode),
      config: {
        templateId: template ? template._id : '',
        source: 'preset',
      },
      createdBy: session.openid,
    });
  }

  const indicators = [];
  for (const item of indicatorSeed) {
    const existing = await listDocs(COLLECTIONS.indicatorDefinitions, {
      tenantId: payload.tenantId,
      speciesCode,
      indicatorCode: item.indicatorCode,
    }, { limit: 1 });

    const patch = {
      tenantId: payload.tenantId,
      speciesCode,
      indicatorCode: item.indicatorCode,
      indicatorName: item.indicatorName,
      groupCode: item.groupCode,
      dataType: item.dataType || 'number',
      unit: item.unit || '',
      enumOptions: item.enumOptions || [],
      threshold: item.threshold || {},
      chartType: item.chartType || 'line',
      enabled: true,
    };

    if (existing[0]) {
      await updateDoc(COLLECTIONS.indicatorDefinitions, existing[0]._id, patch);
      indicators.push(await safeGet(COLLECTIONS.indicatorDefinitions, existing[0]._id));
    } else {
      indicators.push(await addDoc(COLLECTIONS.indicatorDefinitions, {
        ...patch,
        createdBy: session.openid,
      }));
    }
  }

  const stages = [];
  for (const item of stageSeed) {
    const existing = await listDocs(COLLECTIONS.stageDefinitions, {
      tenantId: payload.tenantId,
      speciesCode,
      stageCode: item.stageCode,
    }, { limit: 1 });

    const patch = {
      tenantId: payload.tenantId,
      speciesCode,
      stageCode: item.stageCode,
      stageName: item.stageName,
      sortOrder: Number(item.sortOrder) || 0,
      dayRange: item.dayRange || {},
      threshold: item.threshold || {},
      enabled: true,
    };

    if (existing[0]) {
      await updateDoc(COLLECTIONS.stageDefinitions, existing[0]._id, patch);
      stages.push(await safeGet(COLLECTIONS.stageDefinitions, existing[0]._id));
    } else {
      stages.push(await addDoc(COLLECTIONS.stageDefinitions, {
        ...patch,
        createdBy: session.openid,
      }));
    }
  }

  const rules = [];
  for (const item of ruleSeed) {
    const existing = await listDocs(COLLECTIONS.alertRules, {
      tenantId: payload.tenantId,
      ruleCode: item.ruleCode,
    }, { limit: 1 });

    const patch = {
      tenantId: payload.tenantId,
      farmId: payload.farmId || '',
      speciesCode,
      ruleCode: item.ruleCode,
      ruleName: item.ruleName,
      severity: item.severity || 'MEDIUM',
      enabled: true,
      condition: {
        indicatorCode: item.indicatorCode,
        operator: item.operator,
        thresholdValue: item.thresholdValue,
      },
      suggestion: item.suggestion || '',
      notifyRoles: item.notifyRoles || ['OWNER', 'MANAGER', 'TECHNICIAN'],
    };

    if (existing[0]) {
      await updateDoc(COLLECTIONS.alertRules, existing[0]._id, patch);
      rules.push(await safeGet(COLLECTIONS.alertRules, existing[0]._id));
    } else {
      rules.push(await addDoc(COLLECTIONS.alertRules, {
        ...patch,
        createdBy: session.openid,
      }));
    }
  }

  return {
    speciesCode,
    template,
    config,
    indicators,
    stages,
    rules,
    summary: {
      indicatorCount: indicators.length,
      stageCount: stages.length,
      ruleCount: rules.length,
    },
  };
}

module.exports = {
  listSpeciesTemplates,
  listTenantSpeciesConfigs,
  upsertTenantSpeciesConfig,
  listIndicators,
  upsertIndicator,
  listStages,
  upsertStage,
  listAlertRules,
  upsertAlertRule,
  bootstrapSpeciesAssets,
};
