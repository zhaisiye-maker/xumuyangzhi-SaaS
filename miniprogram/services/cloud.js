const GENERIC_ERROR_MESSAGE = '操作未完成，请稍后重试';
const INVALID_ENV_MESSAGE = '当前小程序 AppID 未绑定到云环境，请在微信开发者工具切换正确 AppID，或到 CloudBase 控制台将该小程序关联到环境。';

const TECHNICAL_MESSAGE_PATTERNS = [
  /TypeError|ReferenceError|SyntaxError|RangeError/i,
  /Cannot\s|Unexpected\s|Failed to/i,
  /\bcallFunction\b|\bcallBff\b|\bauthSession\b|\bcollection\b|\bdocument\b/i,
  /\b(_id|tenantId|farmId|unitId)\b/,
  /https?:\/\//i,
  /[\r\n\t]/,
  /[{}\[\]]/,
];

function resolveErrorText(errorOrMessage, fallback = GENERIC_ERROR_MESSAGE) {
  const text = typeof errorOrMessage === 'string'
    ? errorOrMessage
    : String((errorOrMessage && errorOrMessage.message) || '').trim();
  if (!text) {
    return fallback;
  }

  if (/INVALID_ENV|Environment not found|环境不存在/i.test(text)) {
    return INVALID_ENV_MESSAGE;
  }

  const isTechnicalMessage = TECHNICAL_MESSAGE_PATTERNS.some((pattern) => pattern.test(text));
  return isTechnicalMessage ? fallback : text;
}

function normalizeToastMessage(message) {
  return resolveErrorText(message, GENERIC_ERROR_MESSAGE);
}

function showError(message) {
  wx.showToast({
    title: normalizeToastMessage(message),
    icon: 'none',
    duration: 2500,
  });
}

function callFunction(name, data = {}) {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name,
      data,
      success: (res) => resolve(res.result || {}),
      fail: (error) => reject(error),
    });
  });
}

async function callAuthSession() {
  return callBff('getSession');
}

async function callBff(action, payload = {}) {
  const result = await callFunction('bff', { action, payload });
  if (!result.success) {
    throw new Error(result.message || '业务请求失败');
  }
  return result;
}

module.exports = {
  showError,
  callAuthSession,
  callBff,
};
