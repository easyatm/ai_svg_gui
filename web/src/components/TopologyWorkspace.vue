<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { AlertTriangle, Copy, Eye } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import { copyToClipboard } from '../utils/download';
import SvgRenderer from './SvgRenderer.vue';
import type { StructureNode } from '../types';

const appStore = useAppStore();
const projectStore = useProjectStore();

const structure = computed(() => projectStore.structure);

// 无限画布平移缩放状态
const panX = ref(40);
const panY = ref(80);
const scale = ref(0.9);
const isPanning = ref(false);
let panStart = { x: 0, y: 0, origX: 0, origY: 0 };

// 节点位置表 (filePath -> { x, y })
const nodePositions = reactive<Record<string, { x: number; y: number }>>({});
const draggingNode = ref<{ path: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
const movedDuringDrag = ref(false);

const NODE_W = 190;
const NODE_H = 228;

// 有关联的节点（至少有入链或出链）
const connectedNodes = computed(() => (structure.value?.nodes || []).filter((n) => !n.isOrphan));
const orphanNodes = computed(() => structure.value?.orphanNodes || []);

// 断链幽灵节点（目标文件尚不存在）
const missingTargetNodes = computed(() => {
  const existing = new Set((structure.value?.nodes || []).map((n) => n.path));
  const missing = new Set<string>();
  for (const e of structure.value?.edges || []) {
    if (e.broken && e.target && !existing.has(e.target)) {
      missing.add(e.target);
    }
  }
  return Array.from(missing);
});

const entryNodePath = computed(() => {
  const list = connectedNodes.value;
  const hit =
    list.find((n) => n.path === 'index.svg' || n.path === 'home.svg') ||
    list.find((n) => n.path.endsWith('/index.svg') || n.path.endsWith('/home.svg')) ||
    list.find((n) => n.inDegree === 0 && n.outDegree > 0);
  return hit?.path || list[0]?.path || null;
});

function autoLayout() {
  const nodes = connectedNodes.value;
  const edges = structure.value?.edges || [];
  const adj = new Map<string, string[]>();
  const inDeg = new Map<string, number>();

  for (const n of nodes) {
    adj.set(n.path, []);
    inDeg.set(n.path, 0);
  }
  for (const e of edges) {
    if (!e.broken && adj.has(e.source) && inDeg.has(e.target)) {
      adj.get(e.source)!.push(e.target);
      inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
    }
  }

  // 分层 BFS
  const layerMap = new Map<string, number>();
  const queue: string[] = [];

  if (entryNodePath.value) {
    layerMap.set(entryNodePath.value, 0);
    queue.push(entryNodePath.value);
  }
  for (const n of nodes) {
    if ((inDeg.get(n.path) ?? 0) === 0 && !layerMap.has(n.path)) {
      layerMap.set(n.path, 0);
      queue.push(n.path);
    }
  }

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLayer = layerMap.get(curr) ?? 0;
    for (const next of adj.get(curr) || []) {
      if (!layerMap.has(next)) {
        layerMap.set(next, currLayer + 1);
        queue.push(next);
      }
    }
  }

  // 兜底未触达节点
  for (const n of nodes) {
    if (!layerMap.has(n.path)) {
      layerMap.set(n.path, 0);
    }
  }

  const layers = new Map<number, StructureNode[]>();
  for (const n of nodes) {
    const l = layerMap.get(n.path) ?? 0;
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l)!.push(n);
  }

  const maxLayer = Math.max(0, ...layers.keys());
  for (const [layerIdx, items] of layers.entries()) {
    const totalH = items.length * NODE_H + (items.length - 1) * 44;
    const startY = Math.max(60, 260 - totalH / 2);
    items.forEach((node, idx) => {
      nodePositions[node.path] = {
        x: 30 + layerIdx * 265,
        y: startY + idx * (NODE_H + 44)
      };
    });
  }

  // 断链幽灵节点放在最右侧列
  missingTargetNodes.value.forEach((mPath, idx) => {
    nodePositions[mPath] = {
      x: 30 + (maxLayer + 1) * 265,
      y: 80 + idx * (NODE_H + 40)
    };
  });
}

function fitCanvas() {
  panX.value = 32;
  panY.value = 72;
  scale.value = 0.9;
}

watch(
  () => [structure.value?.platform, structure.value?.nodes.length, structure.value?.edges.length],
  () => {
    autoLayout();
  },
  { immediate: true }
);

const renderedEdges = computed(() => {
  const edges = structure.value?.edges || [];
  return edges
    .map((e) => {
      const src = nodePositions[e.source];
      const dst = nodePositions[e.target];
      if (!src || !dst) return null;

      const forward = dst.x >= src.x;
      const sx = forward ? src.x + NODE_W : src.x;
      const sy = src.y + NODE_H / 2;
      const tx = forward ? dst.x : dst.x + NODE_W;
      const ty = dst.y + NODE_H / 2;
      const dx = Math.max(55, Math.abs(tx - sx) * 0.45);
      const c1x = forward ? sx + dx : sx - dx;
      const c2x = forward ? tx - dx : tx + dx;
      const d = `M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${ty}, ${tx} ${ty}`;
      const mx = (sx + tx) / 2;
      const my = (sy + ty) / 2;

      return { ...e, d, mx, my };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
});

function onCanvasMouseDown(e: MouseEvent) {
  if (e.button !== 0) return;
  isPanning.value = true;
  panStart = { x: e.clientX, y: e.clientY, origX: panX.value, origY: panY.value };
}

function onNodeMouseDown(filePath: string, e: MouseEvent) {
  e.stopPropagation();
  movedDuringDrag.value = false;
  const pos = nodePositions[filePath] || { x: 40, y: 80 };
  draggingNode.value = {
    path: filePath,
    startX: e.clientX,
    startY: e.clientY,
    origX: pos.x,
    origY: pos.y
  };
}

function onMouseMove(e: MouseEvent) {
  if (draggingNode.value) {
    const dx = (e.clientX - draggingNode.value.startX) / scale.value;
    const dy = (e.clientY - draggingNode.value.startY) / scale.value;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) movedDuringDrag.value = true;
    nodePositions[draggingNode.value.path] = {
      x: draggingNode.value.origX + dx,
      y: draggingNode.value.origY + dy
    };
    return;
  }
  if (isPanning.value) {
    panX.value = panStart.origX + (e.clientX - panStart.x);
    panY.value = panStart.origY + (e.clientY - panStart.y);
  }
}

function onMouseUp() {
  isPanning.value = false;
  draggingNode.value = null;
}

function onWheel(e: WheelEvent) {
  e.preventDefault();
  const delta = e.deltaY < 0 ? 0.08 : -0.08;
  scale.value = Math.min(1.8, Math.max(0.35, Number((scale.value + delta).toFixed(2))));
}

function openPreview(filePath: string) {
  if (movedDuringDrag.value) return;
  projectStore.selectSvg(filePath, true);
  projectStore.workspaceViewMode = 'tree';
}

async function copyPath(filePath: string) {
  const ok = await copyToClipboard(filePath);
  appStore.showToast(ok ? `已复制路径 ${filePath}` : '复制失败', ok ? 'success' : 'error');
}
</script>

<template>
  <div class="flex-1 flex min-h-0 overflow-hidden stage-dots relative select-none">
    <!-- Left / Main Infinite Topology Canvas -->
    <div
      class="flex-1 relative overflow-hidden cursor-grab active:cursor-grabbing"
      @mousedown="onCanvasMouseDown"
      @mousemove="onMouseMove"
      @mouseup="onMouseUp"
      @mouseleave="onMouseUp"
      @wheel="onWheel"
    >
      <!-- Floating Legend & Stats Bar -->
      <div
        class="absolute top-4 left-5 z-20 h-10 app-surface border app-border rounded-[9px] px-3 flex items-center gap-3 shadow-xs text-xs"
        @mousedown.stop
      >
        <div class="flex items-center gap-1.5 font-medium app-text">
          <span class="w-2.5 h-2.5 rounded-full bg-[#007AFF]" />
          关联节点 {{ connectedNodes.length }}
        </div>
        <span class="app-text-sec">· 跳转连线 {{ structure?.edges.length ?? 0 }}</span>
        <div class="flex items-center gap-1.5 font-medium text-[#D97706]">
          <span class="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
          孤立页面 {{ orphanNodes.length }}
        </div>
        <div
          v-if="(structure?.brokenLinksCount ?? 0) > 0"
          class="flex items-center gap-1 text-[#EF4444] font-medium"
        >
          <AlertTriangle class="w-3.5 h-3.5" />
          断链 {{ structure?.brokenLinksCount }}
        </div>
        <div class="h-4 w-px bg-[var(--border-color)]" />
        <button
          class="h-6 px-2.5 rounded app-subtle hover:app-muted app-text text-[11px] font-medium cursor-pointer"
          @click="autoLayout"
        >
          自动排版
        </button>
        <button
          class="h-6 px-2.5 rounded app-subtle hover:app-muted app-text text-[11px] font-medium cursor-pointer"
          @click="fitCanvas"
        >
          适应画布
        </button>
      </div>

      <!-- Empty State -->
      <div
        v-if="connectedNodes.length === 0 && orphanNodes.length === 0"
        class="absolute inset-0 flex items-center justify-center pointer-events-none"
      >
        <div class="app-surface border app-border rounded-xl px-6 py-5 text-center shadow-sm">
          <div class="text-sm font-semibold app-text">暂无拓扑数据</div>
          <div class="text-xs app-text-muted mt-1">当前端还没有任何 SVG 页面</div>
        </div>
      </div>

      <!-- Pan / Zoom Transform Layer -->
      <div
        class="absolute inset-0 origin-top-left"
        :style="{ transform: `translate(${panX}px, ${panY}px) scale(${scale})` }"
      >
        <!-- SVG Bezier Edges Layer -->
        <svg class="overflow-visible pointer-events-none absolute top-0 left-0 w-[2000px] h-[2000px]">
          <defs>
            <marker
              id="topo-arrow-blue"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#007AFF" />
            </marker>
            <marker
              id="topo-arrow-red"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#EF4444" />
            </marker>
          </defs>

          <g v-for="edge in renderedEdges" :key="edge.id">
            <path
              :d="edge.d"
              fill="none"
              :stroke="edge.broken ? '#EF4444' : '#007AFF'"
              :stroke-width="edge.broken ? 1.8 : 2"
              :stroke-dasharray="edge.broken ? '5 4' : undefined"
              :marker-end="edge.broken ? 'url(#topo-arrow-red)' : 'url(#topo-arrow-blue)'"
            />
            <g :transform="`translate(${edge.mx}, ${edge.my})`">
              <rect
                x="-46"
                y="-10"
                width="92"
                height="20"
                rx="10"
                :fill="edge.broken ? '#FEF2F2' : '#FFFFFF'"
                :stroke="edge.broken ? '#FCA5A5' : '#B3D7FF'"
                stroke-width="1"
              />
              <text
                x="0"
                y="4"
                text-anchor="middle"
                font-size="10"
                :fill="edge.broken ? '#EF4444' : '#007AFF'"
                font-weight="500"
              >
                {{ edge.broken ? '断链' : (edge.label || '跳转').slice(0, 10) }}
              </text>
            </g>
          </g>
        </svg>

        <!-- Connected Nodes -->
        <div
          v-for="node in connectedNodes"
          :key="node.path"
          class="absolute app-surface rounded-[10px] shadow-sm hover:shadow-md transition-shadow overflow-hidden cursor-pointer flex flex-col"
          :class="
            node.path === entryNodePath
              ? 'border-2 border-[#007AFF]'
              : 'border border-[#D1D5DB] dark:border-[#374151]'
          "
          :style="{
            left: `${(nodePositions[node.path]?.x ?? 40)}px`,
            top: `${(nodePositions[node.path]?.y ?? 80)}px`,
            width: `${NODE_W}px`,
            height: `${NODE_H}px`
          }"
          @mousedown="onNodeMouseDown(node.path, $event)"
          @click="openPreview(node.path)"
        >
          <div
            class="h-8 px-2.5 flex items-center justify-between gap-1 border-b shrink-0"
            :class="
              node.path === entryNodePath
                ? 'bg-[#EEF5FF] border-[#B3D7FF] dark:bg-blue-950/50 dark:border-blue-800'
                : 'app-subtle app-border'
            "
          >
            <span
              class="text-[11px] font-mono font-semibold truncate"
              :class="node.path === entryNodePath ? 'text-[#007AFF]' : 'app-text'"
            >
              {{ node.path }}
            </span>
            <span
              v-if="node.path === entryNodePath"
              class="px-1.5 py-0.5 rounded bg-[#007AFF] text-white text-[9px] font-semibold shrink-0"
            >
              入口页
            </span>
          </div>

          <div class="flex-1 p-2 app-subtle overflow-hidden relative flex items-center justify-center">
            <div class="w-full h-full bg-white rounded border border-[#E5E7EB] overflow-hidden">
              <SvgRenderer :svg-content="node.svgContent" :interactive="false" :fit-container="true" />
            </div>
          </div>

          <div class="h-6 px-2.5 flex items-center justify-between text-[10px] app-text-muted border-t app-border">
            <span class="font-mono">v{{ node.version }}</span>
            <span>入 {{ node.inDegree }} · 出 {{ node.outDegree }}</span>
          </div>
        </div>

        <!-- Missing / Broken Target Ghost Nodes -->
        <div
          v-for="mPath in missingTargetNodes"
          :key="mPath"
          class="absolute rounded-[10px] border-2 border-dashed border-[#EF4444] bg-[#FEF2F2]/90 dark:bg-red-950/40 p-3 flex flex-col items-center justify-center text-center"
          :style="{
            left: `${(nodePositions[mPath]?.x ?? 400)}px`,
            top: `${(nodePositions[mPath]?.y ?? 100)}px`,
            width: `${NODE_W}px`,
            height: `${NODE_H}px`
          }"
          @mousedown="onNodeMouseDown(mPath, $event)"
        >
          <AlertTriangle class="w-6 h-6 text-[#EF4444] mb-2" />
          <div class="text-xs font-mono font-semibold text-[#EF4444] break-all">{{ mPath }}</div>
          <span class="mt-2 px-2 py-0.5 rounded-full bg-[#EF4444] text-white text-[10px] font-semibold">
            待创建 / 断链
          </span>
        </div>
      </div>

      <!-- Bottom-Left Canvas Zoom & Hint -->
      <div class="absolute bottom-4 left-5 z-20 flex items-center gap-3" @mousedown.stop>
        <div class="h-8 px-2.5 rounded-lg app-surface border app-border flex items-center gap-2 text-xs shadow-xs">
          <span class="font-mono app-text w-9 text-center">{{ Math.round(scale * 100) }}%</span>
          <button
            class="px-1.5 app-text-sec hover:app-text cursor-pointer"
            @click="scale = Math.max(0.35, Number((scale - 0.1).toFixed(2)))"
          >
            −
          </button>
          <button
            class="px-1.5 app-text-sec hover:app-text cursor-pointer"
            @click="scale = Math.min(1.8, Number((scale + 0.1).toFixed(2)))"
          >
            +
          </button>
          <button class="px-1.5 text-[#007AFF] font-mono text-[11px] cursor-pointer" @click="scale = 1">
            1:1
          </button>
        </div>
        <span class="hidden md:inline text-xs app-text-muted">
          提示：可拖拽画布或节点，点击任意页面节点即可进入交互预览
        </span>
      </div>
    </div>

    <!-- Right Dedicated Container: 孤立页面区 -->
    <aside class="w-[310px] shrink-0 border-l-2 border-dashed border-[#F59E0B]/60 bg-[#FFFDF7] dark:bg-[#1A1812] flex flex-col min-h-0">
      <div class="p-4 border-b border-[#FDE68A]/70 dark:border-amber-900/50">
        <div class="flex items-center gap-2">
          <span class="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
          <h3 class="text-sm font-bold app-text">孤立页面 ({{ orphanNodes.length }})</h3>
        </div>
        <p class="text-[11px] app-text-sec mt-1">无入链且无出链 · 未接入主流程</p>
      </div>

      <div class="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        <div v-if="orphanNodes.length === 0" class="py-10 text-center text-xs app-text-muted">
          当前端没有孤立页面 ✓
        </div>

        <div
          v-for="node in orphanNodes"
          :key="node.path"
          class="app-surface rounded-[10px] border border-[#FDE68A] dark:border-amber-800/70 overflow-hidden shadow-xs"
        >
          <div class="h-8 px-3 bg-[#FFFBEB] dark:bg-amber-950/40 flex items-center justify-between gap-2 border-b border-[#FDE68A]/60">
            <span class="text-[11px] font-mono font-semibold app-text truncate">{{ node.path }}</span>
            <span class="px-1.5 py-0.5 rounded bg-[#F59E0B] text-white text-[10px] font-semibold shrink-0">
              孤立
            </span>
          </div>

          <div class="p-2.5 app-subtle">
            <div class="h-36 bg-white rounded-md border border-[#E5E7EB] overflow-hidden">
              <SvgRenderer :svg-content="node.svgContent" :interactive="false" :fit-container="true" />
            </div>
          </div>

          <div class="px-3 py-2 flex items-center justify-between text-[11px] border-t app-border">
            <div class="flex items-center gap-3">
              <button
                class="text-[#007AFF] font-medium hover:underline flex items-center gap-1 cursor-pointer"
                @click="openPreview(node.path)"
              >
                <Eye class="w-3 h-3" />
                交互预览
              </button>
              <button
                class="app-text-sec hover:app-text flex items-center gap-1 cursor-pointer"
                @click="copyPath(node.path)"
              >
                <Copy class="w-3 h-3" />
                复制路径
              </button>
            </div>
            <span class="font-mono app-text-muted">v{{ node.version }}</span>
          </div>
        </div>
      </div>
    </aside>
  </div>
</template>
