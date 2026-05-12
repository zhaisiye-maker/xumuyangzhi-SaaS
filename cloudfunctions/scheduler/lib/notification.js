const cloud = require('wx-server-sdk');

function nowIso() {
  return new Date().toISOString();
}

function normalizeArray(value) {
  if (Array.isArray(value)) {
    return value.filter(Boolean);
  }
  if (value === undefined || value === null || value === '') {
    return [];
  }
  return [value].filter(Boolean);
}

function normalizeTemplatePage(path = '') {
  return String(path || '').trim().replace(/^\//, '') || 'pages/messages/index';
}

function buildTemplateData(message = {}, customPayload = {}) {
  if (customPayload && Object.keys(customPayload).length) {
    return customPayload;
  }
  const timestamp = message.createdAt ? message.createdAt.replace('T', ' ').slice(0, 16) : nowIso().replace('T', ' ').slice(0, 16);
  return {
    thing1: { value: String(message.title || '养殖提醒').slice(0, 20) },
    thing2: { value: String(message.content || '请进入小程序查看详情').slice(0, 20) },
    time3: { value: timestamp },
    phrase4: { value: String(message.priority || '请处理').slice(0, 5) },
  };
}

function hasChannelEnabled(binding = {}, channel = '') {
  const channels = normalizeArray(binding.channels).map((item) => String(item).toUpperCase());
  if (!channels.length) {
    return channel === 'INBOX';
  }
  return channels.includes(String(channel || '').toUpperCase());
}

function isSubscribed(binding = {}, templateId = '') {
  const subscribeStatusMap = binding.subscribeStatusMap || {};
  const status = String(subscribeStatusMap[templateId] || '').trim().toLowerCase();
  return status === 'accept' || status === 'accepted';
}

function isWithinCooldown(lastLog, cooldownMinutes) {
  const deliveredAt = Date.parse((lastLog || {}).deliveredAt || '');
  if (!Number.isFinite(deliveredAt)) {
    return false;
  }
  const cooldownMs = Math.max(Number(cooldownMinutes) || 0, 0) * 60 * 1000;
  return cooldownMs > 0 && (Date.now() - deliveredAt) < cooldownMs;
}

async function findRecentSuccessfulDelivery(db, binding, rule, message) {
  const result = await db.collection('message_delivery_logs').where({
    tenantId: message.tenantId,
    receiverOpenid: binding.openid,
    channel: rule.channel,
    messageId: message._id,
    status: 'SUCCESS',
  }).orderBy('deliveredAt', 'desc').limit(1).get();
  return (result.data || [])[0] || null;
}

async function writeInboxMessage(db, message) {
  const docId = message._id;
  await db.collection('message_inbox').doc(docId).set({
    data: {
      ...message,
      updatedAt: nowIso(),
    },
  });
  return { channel: 'INBOX', status: 'SUCCESS', requestPayload: message };
}

async function sendMiniProgramMessage(binding, rule, message) {
  if (!rule.templateId) {
    return { channel: 'MINIPROGRAM', status: 'SKIPPED', errorMessage: '未配置小程序模板 ID' };
  }
  if (!isSubscribed(binding, rule.templateId)) {
    return { channel: 'MINIPROGRAM', status: 'SKIPPED', errorMessage: '用户未授权当前订阅模板' };
  }
  const response = await cloud.openapi.subscribeMessage.send({
    touser: binding.openid,
    templateId: rule.templateId,
    page: normalizeTemplatePage(rule.miniprogramPage),
    data: buildTemplateData(message, rule.templatePayload),
    lang: 'zh_CN',
  });
  return { channel: 'MINIPROGRAM', status: 'SUCCESS', requestPayload: rule.templatePayload || {}, responsePayload: response };
}

async function sendOfficialAccountMessage(binding, rule, message) {
  if (!binding.officialOpenid) {
    return { channel: 'OFFICIAL_ACCOUNT', status: 'SKIPPED', errorMessage: '未绑定服务号 OpenID' };
  }
  if (!binding.officialAppId || !rule.templateId) {
    return { channel: 'OFFICIAL_ACCOUNT', status: 'SKIPPED', errorMessage: '未配置服务号 AppID 或模板 ID' };
  }
  const response = await cloud.openapi.uniformMessage.send({
    touser: binding.officialOpenid,
    mpTemplateMsg: {
      appid: binding.officialAppId,
      templateId: rule.templateId,
      miniprogram: {
        appid: binding.miniprogramAppId || '',
        page: normalizeTemplatePage(rule.miniprogramPage),
      },
      data: buildTemplateData(message, rule.templatePayload),
    },
  });
  return { channel: 'OFFICIAL_ACCOUNT', status: 'SUCCESS', requestPayload: rule.templatePayload || {}, responsePayload: response };
}

async function writeDeliveryLog(db, payload) {
  await db.collection('message_delivery_logs').add({
    data: {
      ...payload,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    },
  });
}

async function deliverByRule(db, binding, rule, message) {
  const baseLog = {
    tenantId: message.tenantId,
    receiverOpenid: binding.openid,
    receiverRole: binding.role,
    eventType: message.eventType,
    channel: rule.channel,
    messageId: message._id,
    retryCount: 0,
    ruleId: rule._id || '',
  };
  try {
    if (!hasChannelEnabled(binding, rule.channel)) {
      const skipped = { channel: rule.channel, status: 'SKIPPED', errorMessage: '用户未启用当前接收渠道' };
      await writeDeliveryLog(db, {
        ...baseLog,
        status: skipped.status,
        requestPayload: {},
        responsePayload: {},
        errorMessage: skipped.errorMessage,
        deliveredAt: '',
      });
      return skipped;
    }

    const recentSuccess = await findRecentSuccessfulDelivery(db, binding, rule, message);
    if (isWithinCooldown(recentSuccess, rule.cooldownMinutes)) {
      const skipped = { channel: rule.channel, status: 'SKIPPED', errorMessage: '命中冷却时间，跳过重复投递' };
      await writeDeliveryLog(db, {
        ...baseLog,
        status: skipped.status,
        requestPayload: {},
        responsePayload: {},
        errorMessage: skipped.errorMessage,
        deliveredAt: '',
      });
      return skipped;
    }

    let result;
    if (rule.channel === 'INBOX') {
      result = await writeInboxMessage(db, {
        ...message,
        miniprogramPage: rule.miniprogramPage || '',
      });

    } else if (rule.channel === 'MINIPROGRAM') {
      result = await sendMiniProgramMessage(binding, rule, message);
    } else if (rule.channel === 'OFFICIAL_ACCOUNT') {
      result = await sendOfficialAccountMessage(binding, rule, message);
    } else {
      result = { channel: rule.channel, status: 'SKIPPED', errorMessage: '未知渠道' };
    }
    await writeDeliveryLog(db, {
      ...baseLog,
      status: result.status,
      requestPayload: result.requestPayload || {},
      responsePayload: result.responsePayload || {},
      errorMessage: result.errorMessage || '',
      deliveredAt: result.status === 'SUCCESS' ? nowIso() : '',
    });
    return result;
  } catch (error) {
    await writeDeliveryLog(db, {
      ...baseLog,
      status: 'FAILED',
      requestPayload: rule.templatePayload || {},
      responsePayload: {},
      errorCode: error.errCode || error.code || '',
      errorMessage: error.errMsg || error.message || '消息投递失败',
      deliveredAt: '',
    });
    return { channel: rule.channel, status: 'FAILED', errorMessage: error.message || '消息投递失败' };
  }
}

module.exports = {
  nowIso,
  deliverByRule,
};

