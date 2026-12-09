<script setup lang="ts">
import { computed, ref } from 'vue';
import { Search, Download, Copy, Code2, Eye } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import { copyToClipboard, downloadTextFile, formatBytes, formatRelativeTime } from '../utils/download';
import SvgRenderer from './SvgRenderer.vue';

const emit = defineEmits<{
  (e: 'openExport'): void;
}>();

const appStore = useAppStore();
const projectStore = useProjectStore();

const statusFilter = ref<'all' | 'connected' | 'orphan'>('all');
const folderFilter = ref('');
const searchKeyword = ref('');
const cardSize = ref<'lg' | 'md' | 'sm'>('md');

const structure = computed(() => projectStore.structure);

const folderOptions = computed(() => {
  const set = new Set<string>();
  for (const n of structure.value?.nodes || []) {
    if (n.folder) set.add(n.folder);
  }
  return Array.from(set).sort();
});

const filteredNodes = computed(() => {
  const nodes = structure.value?.nodes || [];
  return nodes.filter((n) => {
    if (statusFilter.value === 'connected' && n.isOrphan) return false;
    if (statusFilter.value === 'orphan' && !n.isOrphan) return false;
    if (folderFilter.value && n.folder !== folderFilter.value) return false;
    if (searchKeyword.value.trim()) {
      const kw = searchKeyword.value.trim().toLowerCase();
      if (!n.path.toLowerCase().includes(kw)) return false;
    }
    return true;
  });
});

const gridClass = computed(() => {
  if (cardSize.value === 'lg') return 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';
  if (cardSize.value === 'sm') return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5';
  return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
});

function openInteractive(filePath: string) {
  projectStore.selectSvg(filePath, true);
  projectStore.workspaceViewMode = 'tree';
}

function openSourceEditor(filePath: string) {
  projectStore.selectSvg(filePath, true);
  projectStore.openEditor();
}

async function copySvg(name: string, content: string) {
  const ok = await copyToClipboard(content);
  appStore.showToast(ok ? `已复制 ${name} 源码` : '复制失败', ok ? 'success' : 'error');
}

function downloadSvg(name: string, content: string) {
  downloadTextFile(name, content);
  appStore.showToast(`正在下载 ${name}`);
}
</script>

<template>
  <div class="flex-1 flex flex-col min-h-0 overflow-hidden">
    <!-- Filter & Control Bar (52px) -->
    <div class="h-[52px] app-surface border-b app-border px-5 flex items-center justify-between gap-3 shrink-0">
      <div class="flex items-center gap-2 overflow-x-auto">
        <button
          class="h-7 px-3 rounded-md text-xs font-medium transition cursor-pointer shrink-0"
          :class="
            statusFilter === 'all'
              ? 'bg-[#EEF5FF] text-[#007AFF] font-semibold dark:bg-blue-950/50'
              : 'app-subtle app-text-sec'
          "
          @click="statusFilter = 'all'"
        >
          全部 ({{ structure?.totalCount ?? 0 }})
        </button>
        <button
          class="h-7 px-3 rounded-md text-xs font-medium transition cursor-pointer shrink-0"
          :class="
            statusFilter === 'connected'
              ? 'bg-[#EEF5FF] text-[#007AFF] font-semibold dark:bg-blue-950/50'
              : 'app-subtle app-text-sec'
          "
          @click="statusFilter = 'connected'"
        >
          有关联 ({{ structure?.connectedCount ?? 0 }})
        </button>
        <button
          class="h-7 px-3 rounded-md text-xs font-medium transition cursor-pointer shrink-0"
          :class="
            statusFilter === 'orphan'
              ? 'bg-[#FFFBEB] text-[#D97706] font-semibold border border-[#FDE68A]'
              : 'bg-[#FFFBEB]/70 text-[#D97706] dark:bg-amber-950/30'
          "
          @click="statusFilter = 'orphan'"
        >
          孤立 ({{ structure?.orphanCount ?? 0 }})
        </button>

        <select
          v-model="folderFilter"
          class="h-7 px-2.5 rounded-md app-surface border app-border text-xs app-text outline-none cursor-pointer ml-1"
        >
          <option value="">所有目录</option>
          <option v-for="f in folderOptions" :key="f" :value="f">{{ f }}/</option>
        </select>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <div class="relative hidden sm:block">
          <Search class="w-3.5 h-3.5 app-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            v-model="searchKeyword"
            type="text"
            placeholder="按文件名过滤..."
            class="h-7 w-48 pl-8 pr-2.5 rounded-md app-subtle border app-border text-xs app-text outline-none focus:border-[#007AFF]"
          />
        </div>

        <div class="flex items-center app-muted rounded-md p-0.5 text-[11px]">
          <button
            v-for="sz in ([{ id: 'lg', l: '大' }, { id: 'md', l: '中' }, { id: 'sm', l: '小' }] as const)"
            :key="sz.id"
            class="px-2 h-6 rounded transition cursor-pointer"
            :class="cardSize === sz.id ? 'app-surface text-[#007AFF] font-semibold' : 'app-text-sec'"
            @click="cardSize = sz.id"
          >
            {{ sz.l }}
          </button>
        </div>

        <button
          class="h-7 px-3 rounded-md app-surface border app-border hover:border-[#007AFF] text-xs app-text font-medium cursor-pointer hidden md:block"
          @click="emit('openExport')"
        >
          批量打包下载
        </button>
      </div>
    </div>

    <!-- Gallery Grid -->
    <div class="flex-1 overflow-y-auto p-6">
      <div
        v-if="filteredNodes.length === 0"
        class="max-w-md mx-auto mt-16 p-8 app-surface border app-border rounded-xl text-center"
      >
        <div class="text-sm font-semibold app-text">没有匹配的 SVG 页面</div>
        <div class="text-xs app-text-muted mt-1">尝试清除搜索词或切换端/过滤条件</div>
      </div>

      <div v-else class="grid gap-5 max-w-[1600px] mx-auto" :class="gridClass">
        <div
          v-for="node in filteredNodes"
          :key="node.path"
          class="app-surface rounded-[10px] border overflow-hidden flex flex-col shadow-xs hover:shadow-md transition"
          :class="node.isOrphan ? 'border-[#FDE68A] dark:border-amber-800/70' : 'app-border'"
        >
          <!-- Thumbnail -->
          <div
            class="app-subtle border-b app-border p-3 cursor-pointer flex items-center justify-center"
            :class="cardSize === 'lg' ? 'h-64' : cardSize === 'sm' ? 'h-40' : 'h-52'"
            @click="openInteractive(node.path)"
          >
            <div class="w-full h-full bg-white rounded-md border border-[#E5E7EB] overflow-hidden">
              <SvgRenderer :svg-content="node.svgContent" :interactive="false" :fit-container="true" />
            </div>
          </div>

          <!-- Info -->
          <div class="p-3.5 flex-1 flex flex-col justify-between gap-3">
            <div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-[13px] font-semibold font-mono app-text truncate" :title="node.path">
                  {{ node.path }}
                </span>
                <span
                  v-if="node.isOrphan"
                  class="px-2 py-0.5 rounded bg-[#FFFBEB] text-[#D97706] text-[10px] font-semibold shrink-0"
                >
                  孤立
                </span>
                <span
                  v-else
                  class="px-2 py-0.5 rounded bg-[#EEF5FF] text-[#007AFF] text-[10px] font-semibold shrink-0 font-mono"
                >
                  v{{ node.version }} · 关联 {{ node.inDegree + node.outDegree }}
                </span>
              </div>
              <div class="text-[11px] font-mono app-text-muted mt-1 truncate">
                {{ node.dimensions.width }}×{{ node.dimensions.height }} · {{ formatBytes(node.size) }} ·
                {{ formatRelativeTime(node.updatedAt) }}
              </div>
            </div>

            <!-- Action Strip -->
            <div class="pt-2.5 border-t app-border flex items-center justify-between gap-1.5 text-[11px]">
              <div class="flex items-center gap-1.5">
                <button
                  class="h-7 px-2.5 rounded-md bg-[#EEF5FF] text-[#007AFF] font-semibold hover:bg-[#DCEBFF] flex items-center gap-1 cursor-pointer dark:bg-blue-950/50"
                  @click="openInteractive(node.path)"
                >
                  <Eye class="w-3 h-3" />
                  交互预览
                </button>
                <button
                  class="h-7 px-2 rounded-md app-subtle app-text hover:app-muted flex items-center gap-1 cursor-pointer"
                  @click="openSourceEditor(node.path)"
                >
                  <Code2 class="w-3 h-3" />
                  源码
                </button>
              </div>
              <div class="flex items-center gap-2 app-text-sec">
                <button class="hover:app-text flex items-center gap-0.5 cursor-pointer" @click="copySvg(node.name, node.svgContent)">
                  <Copy class="w-3 h-3" />
                  复制
                </button>
                <button class="hover:app-text flex items-center gap-0.5 cursor-pointer" @click="downloadSvg(node.name, node.svgContent)">
                  <Download class="w-3 h-3" />
                  下载
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
