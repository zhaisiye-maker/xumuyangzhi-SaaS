const cloud = require('wx-server-sdk');

function nowIso() {
  return new Date().toISOString();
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
  const response = await cloud.openapi.subscribeMessage.send({
    touser: binding.openid,
    templateId: rule.templateId,
    page: rule.miniprogramPage || 'pages/messages/index',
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
        page: rule.miniprogramPage || 'pages/messages/index',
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
  };
  try {
    let result;
    if (rule.channel === 'INBOX') {
      result = await writeInboxMessage(db, message);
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
