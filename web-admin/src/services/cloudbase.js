import cloudbase from '@cloudbase/js-sdk';
import { cloudbaseConfig } from '../config/cloudbase';

const app = cloudbase.init({
  ...cloudbaseConfig,
  auth: { detectSessionInUrl: true },
});

const auth = app.auth;

function pickErrorMessage(error, fallback) {
  return error?.message || error?.error_description || fallback;
}

export async function getCloudSession() {
  const { data, error } = await auth.getSession();
  if (error) {
    throw new Error(pickErrorMessage(error, '会话读取失败'));
  }
  return data?.session || null;
}

export async function getCurrentUser() {
  const { data, error } = await auth.getUser();
  if (error) {
    throw new Error(pickErrorMessage(error, '用户读取失败'));
  }
  return data?.user || null;
}

export async function signInAnonymously() {
  const { error } = await auth.signInAnonymously();
  if (error) {
    throw new Error(pickErrorMessage(error, '匿名登录失败'));
  }
  return getCloudSession();
}

export async function signOut() {
  const { error } = await auth.signOut();
  if (error) {
    throw new Error(pickErrorMessage(error, '退出登录失败'));
  }
}

export async function callCloudFunction(name, data = {}) {
  const response = await app.callFunction({ name, data });
  return response?.result || response?.data || response || {};
}

export { app, auth };
