<script setup lang="ts">
import { ref } from 'vue';
import { X, RotateCcw, Trash2 } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import { api } from '../api/client';
import { formatBytes, formatDateTime } from '../utils/download';

const appStore = useAppStore();
const projectStore = useProjectStore();
const restoringId = ref<string | null>(null);

async function handleRestore(trashId: string) {
  if (!projectStore.currentProjectId) return;
  restoringId.value = trashId;
  try {
    const res = await api.restoreTrash(projectStore.currentProjectId, trashId);
    appStore.showToast(`已恢复 ${res.filePath} (v${res.version})`);
    await Promise.all([
      projectStore.fetchTrash(),
      projectStore.fetchStructure(),
      projectStore.fetchProjects()
    ]);
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '恢复失败', 'error');
  } finally {
    restoringId.value = null;
  }
}
</script>

<template>
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="projectStore.trashOpen"
      class="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex justify-end"
      @click.self="projectStore.trashOpen = false"
    >
      <div class="w-full max-w-md app-surface h-full border-l app-border shadow-2xl flex flex-col">
        <div class="h-14 px-5 border-b app-border flex items-center justify-between shrink-0">
          <div class="flex items-center gap-2">
            <Trash2 class="w-4 h-4 text-[#D97706]" />
            <h3 class="text-sm font-bold app-text">软删除回收站 ({{ projectStore.trashItems.length }})</h3>
          </div>
          <button
            class="w-7 h-7 rounded-md hover:app-muted flex items-center justify-center app-text-sec cursor-pointer"
            @click="projectStore.trashOpen = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="flex-1 overflow-y-auto p-4 space-y-3">
          <div
            v-if="projectStore.trashItems.length === 0"
            class="py-16 text-center text-xs app-text-muted"
          >
            回收站为空，所有文件均在工作区中
          </div>

          <div
            v-for="item in projectStore.trashItems"
            :key="item.id"
            class="rounded-xl border app-border app-subtle p-3.5 flex flex-col gap-2"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="px-2 py-0.5 rounded bg-[#FFFBEB] text-[#D97706] text-[10px] font-mono font-semibold uppercase">
                {{ item.platform }}
              </span>
              <span class="text-[11px] app-text-muted font-mono">
                {{ formatBytes(item.size) }} · {{ formatDateTime(item.deleted_at) }}
              </span>
            </div>

            <div class="text-xs font-mono font-semibold app-text break-all">
              {{ item.original_path }}
            </div>

            <div class="flex items-center justify-between pt-1">
              <span class="text-[11px] app-text-sec">
                删除来源：{{ item.deleted_by === 'ai_mcp' ? 'MCP AI (delete_svg)' : '前端手动删除' }}
              </span>
              <button
                :disabled="restoringId === item.id"
                class="h-7 px-3 rounded-md bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                @click="handleRestore(item.id)"
              >
                <RotateCcw class="w-3 h-3" />
                {{ restoringId === item.id ? '恢复中...' : '一键恢复' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>
