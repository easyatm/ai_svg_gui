<script setup lang="ts">
import { Moon, Sun, Settings2, Lock, Unlock } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';

const appStore = useAppStore();

function handleLockSession() {
  appStore.clearInvalidAuth();
  appStore.showToast('已清除本地凭证并锁定会话', 'info');
}
</script>

<template>
  <header class="h-14 app-surface border-b app-border px-5 flex items-center justify-between gap-4 shrink-0 z-30 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
    <!-- Brand + Nav -->
    <div class="flex items-center gap-6 min-w-0">
      <button
        class="flex items-center gap-2.5 text-left cursor-pointer"
        @click="appStore.pageMode = 'dashboard'"
      >
        <div class="w-7 h-7 rounded-[7px] bg-[#007AFF] flex items-center justify-center shrink-0">
          <svg viewBox="0 0 20 20" class="w-4 h-4">
            <path d="M4 10 L10 4 L16 10 L10 16 Z" fill="#FFFFFF" />
          </svg>
        </div>
        <span class="text-[16px] font-bold tracking-tight app-text">SVG Studio</span>
        <span class="px-2 py-0.5 rounded-[5px] app-muted text-[11px] font-medium app-text-sec">
          AI GUI 平台
        </span>
      </button>

      <nav class="flex items-center gap-1 h-14">
        <button
          class="relative h-full px-3 text-sm font-medium transition cursor-pointer flex items-center"
          :class="appStore.pageMode === 'dashboard' ? 'text-[#007AFF] font-semibold' : 'app-text-sec hover:app-text'"
          @click="appStore.pageMode = 'dashboard'"
        >
          项目列表
          <span
            v-if="appStore.pageMode === 'dashboard'"
            class="absolute bottom-0 left-2 right-2 h-[3px] rounded-full bg-[#007AFF]"
          />
        </button>

        <button
          class="relative h-full px-3 text-sm font-medium transition cursor-pointer flex items-center"
          :class="appStore.pageMode === 'mcp-logs' ? 'text-[#007AFF] font-semibold' : 'app-text-sec hover:app-text'"
          @click="appStore.pageMode = 'mcp-logs'"
        >
          MCP 日志审计
          <span
            v-if="appStore.pageMode === 'mcp-logs'"
            class="absolute bottom-0 left-2 right-2 h-[3px] rounded-full bg-[#007AFF]"
          />
        </button>

        <button
          class="h-full px-3 text-sm font-medium app-text-sec hover:app-text transition cursor-pointer flex items-center gap-1.5"
          @click="appStore.showMcpConfigModal = true"
        >
          <Settings2 class="w-3.5 h-3.5" />
          接入配置
        </button>
      </nav>
    </div>

    <!-- Right Status Pills -->
    <div class="flex items-center gap-2 shrink-0">
      <div
        class="hidden sm:flex items-center gap-1.5 h-7 px-3 rounded-full border text-xs font-medium"
        :class="
          appStore.wsConnected
            ? 'bg-[#ECFDF3] border-[#BBF7D0] text-[#07C160] dark:bg-emerald-950/40 dark:border-emerald-800'
            : 'bg-[#FFFBEB] border-[#FDE68A] text-[#D97706] dark:bg-amber-950/40 dark:border-amber-800'
        "
        :title="appStore.wsConnected ? 'WebSocket 实时同步已连接' : 'WebSocket 重连中'"
      >
        <span
          class="w-2 h-2 rounded-full"
          :class="appStore.wsConnected ? 'bg-[#07C160] animate-pulse' : 'bg-[#F59E0B]'"
        />
        <span>服务运行中 :{{ appStore.systemInfo?.port || 31209 }}</span>
      </div>

      <button
        class="hidden md:flex items-center gap-1.5 h-7 px-3 rounded-full app-subtle border app-border text-[11px] font-mono app-text-sec hover:border-[#007AFF] transition cursor-pointer"
        title="查看或配置访问 Token 与 MCP 接入"
        @click="appStore.showMcpConfigModal = true"
      >
        <Lock v-if="appStore.systemInfo?.authEnabled" class="w-3 h-3 text-[#007AFF]" />
        <Unlock v-else class="w-3 h-3 text-[#07C160]" />
        <span>{{ appStore.systemInfo?.authEnabled ? 'Token 鉴权已开启' : '开放访问 /mcp/gui' }}</span>
      </button>

      <button
        v-if="appStore.authRequired && appStore.authenticated"
        class="h-8 px-2.5 rounded-lg app-subtle border app-border text-[11px] app-text-sec hover:text-[#EF4444] transition cursor-pointer"
        title="清除本地保存的 Token 并锁定"
        @click="handleLockSession"
      >
        退出授权
      </button>

      <button
        class="w-8 h-8 rounded-lg app-subtle border app-border flex items-center justify-center app-text-sec hover:app-text transition cursor-pointer"
        :title="appStore.theme === 'light' ? '切换暗色主题' : '切换亮色主题'"
        @click="appStore.toggleTheme()"
      >
        <Moon v-if="appStore.theme === 'light'" class="w-4 h-4" />
        <Sun v-else class="w-4 h-4" />
      </button>
    </div>
  </header>
</template>
