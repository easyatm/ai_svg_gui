<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { setTokenGetter, setUnauthorizedHandler } from './api/client';
import { useAppStore } from './stores/appStore';
import { useProjectStore } from './stores/projectStore';
import { useMcpLogStore } from './stores/mcpLogStore';
import { buildRouteUrl, parseLocationRoute } from './utils/router';
import DashboardView from './views/DashboardView.vue';
import WorkspaceView from './views/WorkspaceView.vue';
import McpLogsView from './components/McpLogsView.vue';
import TokenAuthGate from './components/TokenAuthGate.vue';
import ToastHost from './components/ToastHost.vue';
import type { McpLogRecord } from './types';

const appStore = useAppStore();
const projectStore = useProjectStore();
const logStore = useMcpLogStore();

let ws: WebSocket | null = null;
let reconnectTimer: number | null = null;
let destroyed = false;
const applyingRoute = ref(false);
const routeReady = ref(false);

setTokenGetter(() => appStore.accessToken);
setUnauthorizedHandler(() => {
  appStore.clearInvalidAuth();
  if (ws) {
    ws.close();
    ws = null;
  }
});

function connectWebSocket() {
  if (destroyed) return;
  if (appStore.authRequired && !appStore.authenticated) return;

  if (ws) {
    ws.close();
    ws = null;
  }

  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const tokenQuery = appStore.accessToken ? `?token=${encodeURIComponent(appStore.accessToken)}` : '';
  ws = new WebSocket(`${proto}//${location.host}/ws${tokenQuery}`);

  ws.onopen = () => {
    appStore.wsConnected = true;
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data) as { type: string; payload: Record<string, unknown> };
      if (msg.type === 'PROJECT_UPDATED') {
        projectStore.fetchProjects();
      } else if (msg.type === 'SVG_UPDATED') {
        projectStore.fetchProjects();
        const pid = msg.payload?.projectId as string | undefined;
        const plat = msg.payload?.platform as string | undefined;
        if (projectStore.currentProjectId && (!pid || pid === projectStore.currentProjectId)) {
          if (!plat || plat === projectStore.currentPlatform) {
            projectStore.fetchStructure();
          }
          projectStore.fetchTrash();
        }
      } else if (msg.type === 'MCP_LOG_NEW') {
        logStore.prependRealtimeLog(msg.payload as unknown as McpLogRecord);
      }
    } catch {
      // 忽略异常 WS 消息
    }
  };

  ws.onclose = () => {
    appStore.wsConnected = false;
    if (!destroyed && (!appStore.authRequired || appStore.authenticated)) {
      reconnectTimer = window.setTimeout(connectWebSocket, 2500);
    }
  };

  ws.onerror = () => {
    appStore.wsConnected = false;
  };
}

async function applyRouteFromLocation() {
  const parsed = parseLocationRoute();
  applyingRoute.value = true;
  try {
    if (parsed.pageMode === 'mcp-logs') {
      projectStore.editorOpen = false;
      appStore.pageMode = 'mcp-logs';
      if (parsed.logId) {
        logStore.selectedLogId = parsed.logId;
      }
      return;
    }

    if (parsed.pageMode === 'workspace' && parsed.projectId) {
      const exists = projectStore.projects.some((p) => p.id === parsed.projectId);
      if (!exists) {
        appStore.pageMode = 'dashboard';
        projectStore.currentProjectId = null;
        projectStore.editorOpen = false;
        window.history.replaceState(null, '', '/');
        return;
      }

      appStore.pageMode = 'workspace';
      projectStore.workspaceViewMode = parsed.viewMode;

      const needReloadProject =
        projectStore.currentProjectId !== parsed.projectId ||
        projectStore.currentPlatform !== parsed.platform;

      if (needReloadProject) {
        await projectStore.openProject(parsed.projectId, parsed.platform, parsed.filePath);
      } else if (parsed.filePath && parsed.filePath !== projectStore.activeSvgPath) {
        projectStore.selectSvg(parsed.filePath, false);
      }

      if (parsed.editorOpen && projectStore.activeNode) {
        projectStore.openEditor();
      } else {
        projectStore.editorOpen = false;
      }
      return;
    }

    projectStore.editorOpen = false;
    appStore.pageMode = 'dashboard';
  } finally {
    applyingRoute.value = false;
  }
}

function syncUrlToLocation(replace = false) {
  if (!routeReady.value || applyingRoute.value) return;
  if (appStore.authRequired && !appStore.authenticated) return;

  const targetUrl = buildRouteUrl({
    pageMode: appStore.pageMode,
    projectId: projectStore.currentProjectId,
    platform: projectStore.currentPlatform,
    viewMode: projectStore.workspaceViewMode,
    filePath: projectStore.activeSvgPath,
    editorOpen: projectStore.editorOpen,
    logId: logStore.selectedLogId
  });

  const currentUrl = window.location.pathname + window.location.search;
  if (targetUrl !== currentUrl) {
    if (replace) {
      window.history.replaceState(null, '', targetUrl);
    } else {
      window.history.pushState(null, '', targetUrl);
    }
  }
}

async function bootstrapWorkspaceData() {
  await Promise.all([
    appStore.fetchSystemInfo(),
    projectStore.fetchProjects(),
    logStore.fetchRecentLogs()
  ]);
  await applyRouteFromLocation();
  routeReady.value = true;
  syncUrlToLocation(true);
  connectWebSocket();
}

function onPopState() {
  if (appStore.authRequired && !appStore.authenticated) return;
  applyRouteFromLocation();
}

watch(
  () => [
    appStore.pageMode,
    projectStore.currentProjectId,
    projectStore.currentPlatform,
    projectStore.workspaceViewMode,
    projectStore.activeSvgPath,
    projectStore.editorOpen,
    logStore.selectedLogId
  ],
  () => {
    syncUrlToLocation(false);
  }
);

watch(
  () => appStore.accessToken,
  () => {
    if (!appStore.authRequired || appStore.authenticated) {
      connectWebSocket();
    }
  }
);

onMounted(async () => {
  appStore.initTheme();
  window.addEventListener('popstate', onPopState);
  await appStore.checkAuthStatus();
  if (!appStore.authRequired || appStore.authenticated) {
    await bootstrapWorkspaceData();
  }
});

onBeforeUnmount(() => {
  destroyed = true;
  window.removeEventListener('popstate', onPopState);
  if (reconnectTimer) window.clearTimeout(reconnectTimer);
  if (ws) ws.close();
});
</script>

<template>
  <div
    v-if="appStore.authChecking"
    class="h-screen w-screen flex items-center justify-center bg-[var(--bg-app)] text-xs app-text-muted"
  >
    正在初始化安全状态...
  </div>
  <TokenAuthGate
    v-else-if="appStore.authRequired && !appStore.authenticated"
    @unlocked="bootstrapWorkspaceData"
  />
  <template v-else>
    <DashboardView v-if="appStore.pageMode === 'dashboard'" />
    <WorkspaceView v-else-if="appStore.pageMode === 'workspace'" />
    <McpLogsView v-else />
  </template>
  <ToastHost />
</template>
