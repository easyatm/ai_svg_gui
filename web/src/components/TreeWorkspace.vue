<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Copy,
  Download,
  Trash2,
  Code2,
  History,
  AlertTriangle,
  CheckCircle2,
  ExternalLink
} from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import { api } from '../api/client';
import { copyToClipboard, downloadTextFile, formatBytes, formatRelativeTime } from '../utils/download';
import DirectoryTreeNode from './DirectoryTreeNode.vue';
import SvgRenderer from './SvgRenderer.vue';
import MobileShell from './MobileShell.vue';
import type { SvgVersionDetail } from '../types';

const appStore = useAppStore();
const projectStore = useProjectStore();

const filterMode = ref<'all' | 'connected' | 'orphan'>('all');
const highlightHotspots = ref(false);
const zoomScale = ref(1);
const framelessMobile = ref(false);
const inspectorTab = ref<'links' | 'history'>('links');
const previewingVersion = ref<SvgVersionDetail | null>(null);
const loadingPreview = ref(false);

const activeNode = computed(() => projectStore.activeNode);
const structure = computed(() => projectStore.structure);

const displayedSvgContent = computed(() => {
  if (previewingVersion.value) return previewingVersion.value.svgContent;
  return activeNode.value?.svgContent || '';
});

watch(
  () => [projectStore.activeSvgPath, projectStore.currentPlatform, projectStore.currentProjectId],
  () => {
    previewingVersion.value = null;
  }
);

async function handlePreviewVersion(versionId: number, index: number) {
  if (!projectStore.currentProjectId) return;
  if (index === 0) {
    previewingVersion.value = null;
    return;
  }
  loadingPreview.value = true;
  try {
    const res = await api.getHistoryVersion(projectStore.currentProjectId, versionId);
    previewingVersion.value = res.version;
    appStore.showToast(`正在预览历史版本 v${res.version.version}`, 'info');
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '加载历史版本失败', 'error');
  } finally {
    loadingPreview.value = false;
  }
}

function handleSvgNavigate(targetPath: string) {
  if (!structure.value) return;
  const exists = structure.value.nodes.some((n) => n.path === targetPath);
  if (!exists) {
    appStore.showToast(`目标页面尚未创建 (断链): ${targetPath}`, 'error');
    return;
  }
  projectStore.selectSvg(targetPath, true);
  appStore.showToast(`已跳转至 ${targetPath}`, 'info');
}

function handleSvgBack() {
  if (projectStore.canGoBack) {
    projectStore.goBack();
    appStore.showToast('已返回上一页', 'info');
  } else {
    appStore.showToast('当前已是浏览历史第一页', 'info');
  }
}

async function handleCopySvg() {
  if (!activeNode.value) return;
  const ok = await copyToClipboard(activeNode.value.svgContent);
  appStore.showToast(ok ? `已复制 ${activeNode.value.name} SVG 源码` : '复制失败', ok ? 'success' : 'error');
}

function handleDownloadSvg() {
  if (!activeNode.value) return;
  downloadTextFile(activeNode.value.name, activeNode.value.svgContent);
  appStore.showToast(`正在下载 ${activeNode.value.name}`);
}

async function handleSoftDelete(filePath: string) {
  if (!projectStore.currentProjectId) return;
  try {
    await api.softDeleteSvg(projectStore.currentProjectId, projectStore.currentPlatform, filePath);
    appStore.showToast(`已软删除 ${filePath}（可在回收站恢复）`);
    await Promise.all([
      projectStore.fetchStructure(),
      projectStore.fetchTrash(),
      projectStore.fetchProjects()
    ]);
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '删除失败', 'error');
  }
}

async function handleQuickRollback(versionId: number, versionNum: number) {
  if (!projectStore.currentProjectId || !activeNode.value) return;
  try {
    const res = await api.rollbackSvg(projectStore.currentProjectId, {
      platform: projectStore.currentPlatform,
      path: activeNode.value.path,
      versionId
    });
    appStore.showToast(`已无损回滚至 v${versionNum}，生成新版本 v${res.version}`);
    await projectStore.fetchStructure();
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '回滚失败', 'error');
  }
}

function zoomIn() {
  zoomScale.value = Math.min(2, Number((zoomScale.value + 0.15).toFixed(2)));
}
function zoomOut() {
  zoomScale.value = Math.max(0.35, Number((zoomScale.value - 0.15).toFixed(2)));
}
function resetZoom() {
  zoomScale.value = 1;
}
</script>

<template>
  <div class="flex-1 flex min-h-0 overflow-hidden">
    <!-- Left Sidebar: Physical Directory Tree (268px) -->
    <aside class="w-[268px] shrink-0 app-surface border-r app-border flex flex-col min-h-0">
      <div class="p-3 border-b app-border">
        <div class="flex items-center justify-between mb-2.5">
          <span class="text-xs font-semibold font-mono app-text">
            物理目录 /{{ projectStore.currentPlatform }}/
          </span>
          <span class="text-[11px] app-text-muted">
            {{ structure?.totalCount ?? 0 }} 个文件
          </span>
        </div>

        <div class="grid grid-cols-3 gap-1.5 text-[11px]">
          <button
            class="h-6 rounded-md font-medium transition cursor-pointer"
            :class="
              filterMode === 'all'
                ? 'bg-[#EEF5FF] text-[#007AFF] font-semibold dark:bg-blue-950/50'
                : 'app-subtle app-text-sec'
            "
            @click="filterMode = 'all'"
          >
            全部 {{ structure?.totalCount ?? 0 }}
          </button>
          <button
            class="h-6 rounded-md font-medium transition cursor-pointer"
            :class="
              filterMode === 'connected'
                ? 'bg-[#EEF5FF] text-[#007AFF] font-semibold dark:bg-blue-950/50'
                : 'app-subtle app-text-sec'
            "
            @click="filterMode = 'connected'"
          >
            有关联 {{ structure?.connectedCount ?? 0 }}
          </button>
          <button
            class="h-6 rounded-md font-medium transition cursor-pointer"
            :class="
              filterMode === 'orphan'
                ? 'bg-[#FFFBEB] text-[#D97706] font-semibold border border-[#FDE68A]'
                : 'bg-[#FFFBEB]/60 text-[#D97706] dark:bg-amber-950/30'
            "
            @click="filterMode = 'orphan'"
          >
            孤立 {{ structure?.orphanCount ?? 0 }}
          </button>
        </div>
      </div>

      <!-- Tree List -->
      <div class="flex-1 overflow-y-auto p-2">
        <div v-if="!structure || structure.tree.length === 0" class="py-12 px-4 text-center text-xs app-text-muted">
          当前端暂无 SVG 文件，请通过 AI MCP 调用 <code class="font-mono">write_svg</code> 创建页面
        </div>
        <template v-else>
          <DirectoryTreeNode
            v-for="item in structure.tree"
            :key="item.path"
            :item="item"
            :active-path="projectStore.activeSvgPath"
            :filter-mode="filterMode"
            @select="projectStore.selectSvg($event, true)"
            @delete="handleSoftDelete"
          />
        </template>
      </div>

      <!-- Bottom Docked Trash Trigger -->
      <div class="p-3 border-t app-border">
        <button
          class="w-full h-10 px-3 rounded-lg app-subtle border app-border hover:border-[#007AFF] flex items-center justify-between text-xs transition cursor-pointer"
          @click="projectStore.trashOpen = true; projectStore.fetchTrash()"
        >
          <span class="flex items-center gap-1.5 app-text-sec font-medium">
            <Trash2 class="w-3.5 h-3.5 text-[#D97706]" />
            回收站 ({{ projectStore.trashItems.length }} 软删除)
          </span>
          <span class="text-[#007AFF] font-medium text-[11px]">查看/恢复</span>
        </button>
      </div>
    </aside>

    <!-- Center Interactive Canvas -->
    <section class="flex-1 flex flex-col min-w-0 min-h-0 stage-dots relative">
      <!-- Floating Canvas Toolbar -->
      <div class="px-4 pt-3 pb-1 shrink-0">
        <div class="h-[42px] app-surface border app-border rounded-[10px] px-2.5 flex items-center justify-between gap-2 shadow-xs">
          <!-- History + Breadcrumb -->
          <div class="flex items-center gap-1.5 min-w-0">
            <button
              :disabled="!projectStore.canGoBack"
              class="w-7 h-7 rounded-md app-subtle flex items-center justify-center app-text-sec hover:app-text disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              title="后退"
              @click="projectStore.goBack()"
            >
              <ArrowLeft class="w-3.5 h-3.5" />
            </button>
            <button
              :disabled="!projectStore.canGoForward"
              class="w-7 h-7 rounded-md app-subtle flex items-center justify-center app-text-sec hover:app-text disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              title="前进"
              @click="projectStore.goForward()"
            >
              <ArrowRight class="w-3.5 h-3.5" />
            </button>
            <button
              class="w-7 h-7 rounded-md app-subtle flex items-center justify-center app-text-sec hover:app-text cursor-pointer"
              title="刷新结构"
              @click="projectStore.fetchStructure()"
            >
              <RotateCw class="w-3.5 h-3.5" />
            </button>

            <div class="h-4 w-px bg-[var(--border-color)] mx-1 shrink-0" />

            <div class="text-xs font-mono truncate">
              <span class="app-text-muted">{{ projectStore.currentPlatform }} / </span>
              <span class="app-text font-semibold">{{ activeNode?.path || '未选择文件' }}</span>
            </div>
          </div>

          <!-- Controls -->
          <div class="flex items-center gap-1.5 shrink-0">
            <!-- Mobile Shell Toggle -->
            <button
              v-if="projectStore.currentPlatform === 'mobile'"
              class="h-7 px-2.5 rounded-md border text-[11px] font-medium transition cursor-pointer"
              :class="
                !framelessMobile
                  ? 'bg-[#EEF5FF] border-[#B3D7FF] text-[#007AFF] dark:bg-blue-950/50 dark:border-blue-700'
                  : 'app-surface app-border app-text-sec hover:app-subtle'
              "
              title="切换 iPhone 16 Pro 壳体 / 无边框"
              @click="framelessMobile = !framelessMobile"
            >
              {{ framelessMobile ? '无边框' : 'iPhone 16 Pro' }}
            </button>

            <!-- Hotspot Toggle -->
            <button
              class="h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-1.5 transition cursor-pointer"
              :class="
                highlightHotspots
                  ? 'bg-[#EEF5FF] border-[#B3D7FF] text-[#007AFF] dark:bg-blue-950/50 dark:border-blue-700'
                  : 'app-surface app-border app-text-sec hover:app-subtle'
              "
              @click="highlightHotspots = !highlightHotspots"
            >
              <span>{{ highlightHotspots ? '☑' : '☐' }}</span>
              <span class="hidden xl:inline">显示可点击热区</span>
              <span class="xl:hidden">热区</span>
            </button>

            <!-- Zoom -->
            <div class="hidden sm:flex items-center app-subtle rounded-md border app-border h-7 px-1 gap-0.5 text-[11px]">
              <button class="px-1.5 hover:app-text app-text-sec cursor-pointer" @click="zoomOut">−</button>
              <button class="px-1.5 font-mono app-text cursor-pointer" title="重置 100%" @click="resetZoom">
                {{ Math.round(zoomScale * 100) }}%
              </button>
              <button class="px-1.5 hover:app-text app-text-sec cursor-pointer" @click="zoomIn">+</button>
            </div>

            <button
              :disabled="!activeNode"
              class="h-7 px-2 rounded-md app-surface border app-border text-[11px] app-text hover:app-subtle disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              @click="handleCopySvg"
            >
              <Copy class="w-3 h-3" />
              <span class="hidden lg:inline">复制 SVG</span>
            </button>

            <button
              :disabled="!activeNode"
              class="h-7 px-2 rounded-md app-surface border app-border text-[11px] app-text hover:app-subtle disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              @click="handleDownloadSvg"
            >
              <Download class="w-3 h-3" />
              <span class="hidden lg:inline">下载</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Canvas Stage -->
      <div class="flex-1 overflow-auto p-6 flex items-start justify-center">
        <div
          v-if="!activeNode"
          class="m-auto text-center p-10 app-surface border app-border rounded-2xl shadow-sm max-w-md"
        >
          <div class="text-sm font-semibold app-text mb-1">当前端还没有可预览的 SVG 页面</div>
          <div class="text-xs app-text-sec">
            可使用 AI Agent 通过 MCP 工具 <code class="font-mono text-[#007AFF]">write_svg</code> 编写页面，前端将实时无刷新呈现。
          </div>
        </div>

        <div
          v-else
          class="origin-top transition-transform duration-150"
          :style="{ transform: `scale(${zoomScale})` }"
        >
          <MobileShell
            v-if="projectStore.currentPlatform === 'mobile'"
            :frameless="framelessMobile"
          >
            <SvgRenderer
              :svg-content="displayedSvgContent"
              :current-path="activeNode.path"
              :highlight-hotspots="highlightHotspots"
              :interactive="!previewingVersion"
              @navigate="handleSvgNavigate"
              @back="handleSvgBack"
            />
          </MobileShell>

          <div
            v-else
            class="bg-white rounded-lg shadow-[0_8px_30px_rgba(0,0,0,0.08)] border border-[#D8DCE3] overflow-hidden"
          >
            <SvgRenderer
              :svg-content="displayedSvgContent"
              :current-path="activeNode.path"
              :highlight-hotspots="highlightHotspots"
              :interactive="!previewingVersion"
              @navigate="handleSvgNavigate"
              @back="handleSvgBack"
            />
          </div>
        </div>
      </div>
    </section>

    <!-- Right Inspector Drawer (300px) -->
    <aside class="w-[300px] shrink-0 app-surface border-l app-border flex flex-col min-h-0">
      <!-- Tabs -->
      <div class="h-12 border-b app-border grid grid-cols-2 shrink-0">
        <button
          class="relative text-[13px] font-medium transition cursor-pointer"
          :class="inspectorTab === 'links' ? 'text-[#007AFF] font-semibold' : 'app-text-sec hover:app-text'"
          @click="inspectorTab = 'links'"
        >
          页面与跳链
          <span
            v-if="inspectorTab === 'links'"
            class="absolute bottom-0 left-4 right-4 h-[2.5px] rounded-full bg-[#007AFF]"
          />
        </button>
        <button
          class="relative text-[13px] font-medium transition cursor-pointer"
          :class="inspectorTab === 'history' ? 'text-[#007AFF] font-semibold' : 'app-text-sec hover:app-text'"
          @click="inspectorTab = 'history'"
        >
          历史版本 ({{ projectStore.currentHistory.length }})
          <span
            v-if="inspectorTab === 'history'"
            class="absolute bottom-0 left-4 right-4 h-[2.5px] rounded-full bg-[#007AFF]"
          />
        </button>
      </div>

      <div v-if="!activeNode" class="p-6 text-center text-xs app-text-muted">
        请选择一个 SVG 文件查看详情
      </div>

      <!-- Tab 1: 页面与跳链 -->
      <div v-else-if="inspectorTab === 'links'" class="flex-1 overflow-y-auto p-4 space-y-5">
        <!-- 基础信息 -->
        <div>
          <div class="text-xs font-semibold app-text-sec mb-2">基础信息</div>
          <div class="app-subtle border app-border rounded-lg p-3 space-y-2 text-[11px]">
            <div class="flex justify-between gap-2">
              <span class="app-text-muted shrink-0">物理路径</span>
              <span class="font-mono app-text truncate text-right">{{ projectStore.currentPlatform }}/{{ activeNode.path }}</span>
            </div>
            <div class="flex justify-between gap-2">
              <span class="app-text-muted">画布尺寸</span>
              <span class="font-mono app-text">{{ activeNode.dimensions.width }} × {{ activeNode.dimensions.height }}</span>
            </div>
            <div class="flex justify-between gap-2">
              <span class="app-text-muted">文件大小</span>
              <span class="font-mono app-text">{{ formatBytes(activeNode.size) }}</span>
            </div>
            <div class="flex justify-between gap-2 items-center">
              <span class="app-text-muted">安全校验</span>
              <span class="text-[#07C160] font-medium flex items-center gap-1">
                <CheckCircle2 class="w-3 h-3" />
                XML 合法 · 已禁 script
              </span>
            </div>
          </div>
        </div>

        <!-- 出链 -->
        <div>
          <div class="text-xs font-semibold app-text-sec mb-2">
            出链 · 点击可跳转 ({{ activeNode.outLinks.length }})
          </div>
          <div v-if="activeNode.outLinks.length === 0" class="text-[11px] app-text-muted py-1">
            暂无页面出链
          </div>
          <div v-else class="space-y-1.5">
            <button
              v-for="(link, idx) in activeNode.outLinks"
              :key="idx"
              class="w-full px-3 py-2 rounded-[7px] border text-left flex items-center justify-between gap-2 transition cursor-pointer"
              :class="
                link.broken
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#EF4444] dark:bg-red-950/30 dark:border-red-800'
                  : 'app-surface app-border hover:border-[#007AFF] text-[#007AFF]'
              "
              @click="link.resolvedPath && handleSvgNavigate(link.resolvedPath)"
            >
              <div class="min-w-0">
                <div class="text-xs font-mono truncate">{{ link.rawHref }}</div>
                <div v-if="link.broken" class="text-[10px] flex items-center gap-1 mt-0.5">
                  <AlertTriangle class="w-3 h-3" />
                  {{ link.brokenReason || '断链 / 待创建' }}
                </div>
              </div>
              <ExternalLink v-if="!link.broken" class="w-3.5 h-3.5 shrink-0 app-text-muted" />
            </button>
          </div>
        </div>

        <!-- 入链 -->
        <div>
          <div class="text-xs font-semibold app-text-sec mb-2">
            入链 · 被引用 ({{ activeNode.inLinks.length }})
          </div>
          <div v-if="activeNode.inLinks.length === 0" class="text-[11px] app-text-muted py-1">
            暂无其他页面指向此页
          </div>
          <div v-else class="space-y-1.5">
            <button
              v-for="(inc, idx) in activeNode.inLinks"
              :key="idx"
              class="w-full px-3 py-2 rounded-[7px] app-subtle border app-border hover:border-[#007AFF] text-left flex items-center justify-between gap-2 transition cursor-pointer"
              @click="handleSvgNavigate(inc.source)"
            >
              <span class="text-[11px] font-mono app-text truncate">{{ inc.source }}</span>
              <span class="text-[10px] app-text-muted shrink-0">{{ inc.label }}</span>
            </button>
          </div>
        </div>

        <!-- 最新版本快照 -->
        <div>
          <div class="text-xs font-semibold app-text-sec mb-2">最新版本快照</div>
          <div class="app-subtle border app-border rounded-lg p-3 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <span class="px-1.5 py-0.5 rounded bg-[#EEF5FF] text-[#007AFF] text-[11px] font-mono font-semibold">
                  v{{ activeNode.version }}
                </span>
                <span class="text-xs font-semibold app-text">
                  {{ activeNode.author === 'ai_mcp' ? 'MCP AI 写入' : '前端手动编辑' }}
                </span>
              </div>
              <span class="text-[11px] app-text-muted">{{ formatRelativeTime(activeNode.updatedAt) }}</span>
            </div>
            <div class="text-xs app-text-sec leading-relaxed">
              {{ projectStore.currentHistory[0]?.commit_message || '当前最新版本' }}
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 mt-3">
            <button
              class="h-9 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
              @click="projectStore.openEditor()"
            >
              <Code2 class="w-3.5 h-3.5" />
              编辑源码
            </button>
            <button
              class="h-9 rounded-lg app-surface border app-border hover:app-subtle app-text text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
              @click="projectStore.openEditor()"
            >
              <History class="w-3.5 h-3.5" />
              版本与回滚
            </button>
          </div>
        </div>
      </div>

      <!-- Tab 2: 历史版本 -->
      <div v-else class="flex-1 overflow-y-auto p-3 space-y-2.5">
        <div
          v-if="projectStore.currentHistory.length === 0"
          class="text-center py-8 text-xs app-text-muted"
        >
          暂无历史快照记录
        </div>
        <div
          v-for="(ver, i) in projectStore.currentHistory"
          :key="ver.id"
          class="rounded-lg border p-3 transition cursor-pointer"
          :class="
            previewingVersion?.id === ver.id || (!previewingVersion && i === 0)
              ? 'bg-[#EEF5FF]/80 border-[#007AFF] ring-1 ring-[#007AFF]/40 dark:bg-blue-950/35 dark:border-blue-600'
              : 'app-surface app-border hover:border-[#B3D7FF]'
          "
          @click="handlePreviewVersion(ver.id, i)"
        >
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <div class="flex items-center gap-1.5">
              <span
                class="px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold"
                :class="
                  previewingVersion?.id === ver.id || (!previewingVersion && i === 0)
                    ? 'bg-[#007AFF] text-white'
                    : 'app-muted app-text'
                "
              >
                v{{ ver.version }}
              </span>
              <span class="text-xs font-semibold app-text">
                {{ ver.author === 'ai_mcp' ? 'MCP AI' : '前端编辑' }}
              </span>
              <span
                v-if="previewingVersion?.id === ver.id"
                class="text-[10px] text-[#007AFF] font-semibold"
              >
                预览中
              </span>
            </div>
            <span class="text-[11px] app-text-muted">{{ formatRelativeTime(ver.created_at) }}</span>
          </div>
          <p class="text-xs app-text-sec mb-2.5 break-words">
            {{ ver.commit_message || '无变更说明' }}
          </p>
          <div class="flex items-center gap-2">
            <button
              class="h-6 px-2.5 rounded app-subtle border app-border text-[11px] app-text hover:border-[#007AFF] cursor-pointer"
              @click.stop="projectStore.openEditor(ver.id)"
            >
              {{ i === 0 ? '在编辑器打开' : 'Diff 对比' }}
            </button>
            <button
              v-if="i > 0"
              class="h-6 px-2.5 rounded app-surface border app-border text-[11px] text-[#007AFF] hover:bg-[#EEF5FF] cursor-pointer"
              @click.stop="handleQuickRollback(ver.id, ver.version)"
            >
              回滚到此版
            </button>
          </div>
        </div>
      </div>
    </aside>
  </div>
</template>
