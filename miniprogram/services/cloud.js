function showError(message) {
  wx.showToast({
    title: message || '操作失败',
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
