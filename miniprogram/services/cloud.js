const GENERIC_ERROR_MESSAGE = '操作未完成，请稍后重试';

const TECHNICAL_MESSAGE_PATTERNS = [
  /TypeError|ReferenceError|SyntaxError|RangeError/i,
  /Cannot\s|Unexpected\s|Failed to/i,
  /\bcallFunction\b|\bcallBff\b|\bauthSession\b|\bcollection\b|\bdocument\b/i,
  /\b(_id|tenantId|farmId|unitId)\b/,
  /https?:\/\//i,
  /[\r\n\t]/,
  /[{}\[\]]/,
];

function normalizeToastMessage(message) {
  const text = String(message || '').trim();
  if (!text) {
    return GENERIC_ERROR_MESSAGE;
  }
  const isTechnicalMessage = TECHNICAL_MESSAGE_PATTERNS.some((pattern) => pattern.test(text));
  return isTechnicalMessage ? GENERIC_ERROR_MESSAGE : text;
}

function showError(message) {
  wx.showToast({
    title: normalizeToastMessage(message),
    icon: 'none',
    duration: 2000,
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
  const result = await callFunction('authSession');
  if (!result.success) {
    throw new Error(result.message || '会话初始化失败');
  }
  return result;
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
