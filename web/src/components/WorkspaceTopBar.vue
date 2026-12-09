<script setup lang="ts">
import { Moon, Sun, Trash2, Code2, Download, Activity, ArrowLeft } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import type { WorkspaceViewMode } from '../types';

const emit = defineEmits<{
  (e: 'openExport'): void;
}>();

const appStore = useAppStore();
const projectStore = useProjectStore();

const viewModes: Array<{ id: WorkspaceViewMode; label: string }> = [
  { id: 'tree', label: '目录树交互' },
  { id: 'topology', label: '关系拓扑图' },
  { id: 'gallery', label: '独立平铺' }
];

function onSelectProject(event: Event) {
  const select = event.target as HTMLSelectElement;
  if (select.value && select.value !== projectStore.currentProjectId) {
    projectStore.openProject(select.value);
  }
}
</script>

<template>
  <header class="h-[52px] app-surface border-b app-border px-3 flex items-center justify-between gap-2 shrink-0 z-30 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
    <!-- Left: Back to Projects + Project Switcher -->
    <div class="flex items-center gap-2 min-w-0">
      <button
        class="h-7 px-2.5 rounded-md app-subtle border app-border text-xs font-medium app-text-sec hover:app-text flex items-center gap-1 shrink-0 transition cursor-pointer"
        @click="appStore.pageMode = 'dashboard'"
      >
        <ArrowLeft class="w-3.5 h-3.5" />
        <span>项目</span>
      </button>

      <div class="h-4 w-px bg-[var(--border-color)] shrink-0" />

      <div class="flex items-center gap-2 min-w-0">
        <div class="w-5 h-5 rounded-[5px] bg-[#007AFF] flex items-center justify-center shrink-0">
          <svg viewBox="0 0 16 16" class="w-3 h-3">
            <path d="M4 8 L8 4 L12 8 L8 12 Z" fill="#FFFFFF" />
          </svg>
        </div>

        <select
          :value="projectStore.currentProjectId || ''"
          class="text-sm font-semibold app-text bg-transparent border-0 outline-none cursor-pointer truncate max-w-[180px]"
          @change="onSelectProject"
        >
          <option
            v-for="p in projectStore.projects"
            :key="p.id"
            :value="p.id"
            class="app-surface app-text"
          >
            {{ p.name }}
          </option>
        </select>

        <span class="hidden xl:inline text-[11px] font-mono app-text-muted truncate max-w-[120px]">
          {{ projectStore.currentProject?.id }}
        </span>
      </div>
    </div>

    <!-- Center: Platform Switch + View Mode Switch -->
    <div class="flex items-center gap-2.5 shrink-0">
      <!-- PC / Mobile Segmented Control -->
      <div class="flex items-center app-muted rounded-lg p-[3px] text-xs">
        <button
          class="px-2.5 h-[26px] rounded-[6px] font-medium transition cursor-pointer whitespace-nowrap"
          :class="
            projectStore.currentPlatform === 'pc'
              ? 'app-surface text-[#007AFF] font-semibold shadow-xs'
              : 'app-text-sec hover:app-text'
          "
          @click="projectStore.switchPlatform('pc')"
        >
          PC 版 ({{ projectStore.currentProject?.pc_count ?? 0 }})
        </button>
        <button
          class="px-2.5 h-[26px] rounded-[6px] font-medium transition cursor-pointer whitespace-nowrap"
          :class="
            projectStore.currentPlatform === 'mobile'
              ? 'app-surface text-[#007AFF] font-semibold shadow-xs'
              : 'app-text-sec hover:app-text'
          "
          @click="projectStore.switchPlatform('mobile')"
        >
          移动版 ({{ projectStore.currentProject?.mobile_count ?? 0 }})
        </button>
      </div>

      <!-- View Mode Segmented Control -->
      <div class="flex items-center app-muted rounded-lg p-[3px] text-xs">
        <button
          v-for="m in viewModes"
          :key="m.id"
          class="px-3 h-[26px] rounded-[6px] font-medium transition cursor-pointer whitespace-nowrap"
          :class="
            projectStore.workspaceViewMode === m.id
              ? 'app-surface text-[#007AFF] font-semibold shadow-xs'
              : 'app-text-sec hover:app-text'
          "
          @click="projectStore.workspaceViewMode = m.id"
        >
          {{ m.label }}
        </button>
      </div>
    </div>

    <!-- Right Actions -->
    <div class="flex items-center gap-1.5 shrink-0">
      <button
        class="h-[30px] px-2.5 rounded-md app-surface border app-border text-xs font-medium app-text hover:app-subtle flex items-center gap-1.5 transition cursor-pointer"
        title="软删除回收站"
        @click="projectStore.trashOpen = true; projectStore.fetchTrash()"
      >
        <Trash2 class="w-3.5 h-3.5 text-[#D97706]" />
        <span class="hidden lg:inline">回收站</span>
        <span
          v-if="projectStore.trashItems.length > 0"
          class="px-1.5 py-0.2 rounded-full bg-[#FFFBEB] text-[#D97706] text-[10px] font-mono font-semibold"
        >
          {{ projectStore.trashItems.length }}
        </span>
      </button>

      <button
        class="h-[30px] px-2.5 rounded-md app-surface border app-border text-xs font-medium app-text hover:app-subtle flex items-center gap-1.5 transition cursor-pointer"
        @click="appStore.pageMode = 'mcp-logs'"
      >
        <span class="w-2 h-2 rounded-full bg-[#07C160]" />
        <Activity class="w-3.5 h-3.5 hidden sm:inline app-text-sec" />
        <span class="hidden md:inline">MCP 日志</span>
      </button>

      <button
        :disabled="!projectStore.activeNode"
        class="h-[30px] px-2.5 rounded-md app-surface border app-border text-xs font-medium app-text hover:app-subtle disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition cursor-pointer"
        @click="projectStore.openEditor()"
      >
        <Code2 class="w-3.5 h-3.5 text-[#007AFF]" />
        <span class="hidden sm:inline">源码编辑</span>
      </button>

      <button
        class="h-[30px] px-3 rounded-md bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-medium flex items-center gap-1 shadow-xs transition cursor-pointer"
        @click="emit('openExport')"
      >
        <Download class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">打包导出 ZIP</span>
      </button>

      <button
        class="w-[30px] h-[30px] rounded-md app-subtle border app-border flex items-center justify-center app-text-sec hover:app-text transition cursor-pointer"
        :title="appStore.theme === 'light' ? '切换暗色主题' : '切换亮色主题'"
        @click="appStore.toggleTheme()"
      >
        <Moon v-if="appStore.theme === 'light'" class="w-3.5 h-3.5" />
        <Sun v-else class="w-3.5 h-3.5" />
      </button>
    </div>
  </header>
</template>
