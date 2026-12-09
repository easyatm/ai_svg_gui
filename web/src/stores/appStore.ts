import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { AppPageMode, SystemInfo } from '../types';
import { api, getStoredToken, TOKEN_STORAGE_KEY } from '../api/client';

export const useAppStore = defineStore('app', () => {
  const pageMode = ref<AppPageMode>('dashboard');
  const theme = ref<'light' | 'dark'>(
    (localStorage.getItem('svg_studio_theme') as 'light' | 'dark') || 'light'
  );
  const wsConnected = ref(false);
  const systemInfo = ref<SystemInfo | null>(null);
  const showMcpConfigModal = ref(false);

  const accessToken = ref(getStoredToken());
  const authRequired = ref(false);
  const authenticated = ref(false);
  const authChecking = ref(true);

  const toastVisible = ref(false);
  const toastMessage = ref('');
  const toastType = ref<'success' | 'error' | 'info'>('success');
  let toastTimer: number | null = null;

  function applyTheme(next: 'light' | 'dark') {
    theme.value = next;
    localStorage.setItem('svg_studio_theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
  }

  function toggleTheme() {
    applyTheme(theme.value === 'light' ? 'dark' : 'light');
  }

  function initTheme() {
    applyTheme(theme.value);
  }

  function showToast(msg: string, type: 'success' | 'error' | 'info' = 'success') {
    toastMessage.value = msg;
    toastType.value = type;
    toastVisible.value = true;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastVisible.value = false;
    }, 2600);
  }

  function setAccessToken(token: string, persist = true) {
    const clean = (token || '').trim();
    accessToken.value = clean;
    if (clean && persist) {
      localStorage.setItem(TOKEN_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  }

  async function checkAuthStatus() {
    authChecking.value = true;
    try {
      const res = await api.getAuthStatus();
      authRequired.value = res.authRequired;
      authenticated.value = res.authenticated;
    } catch {
      authRequired.value = false;
      authenticated.value = true;
    } finally {
      authChecking.value = false;
    }
  }

  async function verifyAndLogin(token: string, persist = true) {
    const clean = token.trim();
    await api.verifyToken(clean);
    setAccessToken(clean, persist);
    authRequired.value = true;
    authenticated.value = true;
  }

  function clearInvalidAuth() {
    setAccessToken('', false);
    authRequired.value = true;
    authenticated.value = false;
  }

  async function fetchSystemInfo() {
    try {
      const info = await api.getSystemInfo();
      systemInfo.value = info;
      authRequired.value = info.authEnabled;
    } catch {
      // 忽略系统信息获取失败
    }
  }

  return {
    pageMode,
    theme,
    wsConnected,
    systemInfo,
    showMcpConfigModal,
    accessToken,
    authRequired,
    authenticated,
    authChecking,
    toastVisible,
    toastMessage,
    toastType,
    toggleTheme,
    initTheme,
    showToast,
    setAccessToken,
    checkAuthStatus,
    verifyAndLogin,
    clearInvalidAuth,
    fetchSystemInfo
  };
});
