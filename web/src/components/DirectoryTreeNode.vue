<script setup lang="ts">
import { ref } from 'vue';
import { ChevronDown, ChevronRight, Folder, FileCode2, Trash2 } from 'lucide-vue-next';
import type { DirectoryTreeItem } from '../types';

const props = defineProps<{
  item: DirectoryTreeItem;
  activePath: string | null;
  filterMode: 'all' | 'connected' | 'orphan';
  depth?: number;
}>();

const emit = defineEmits<{
  (e: 'select', path: string): void;
  (e: 'delete', path: string): void;
}>();

const expanded = ref(true);

function matchesFilter(nodeItem: DirectoryTreeItem): boolean {
  if (nodeItem.type === 'file' && nodeItem.node) {
    if (props.filterMode === 'connected') return !nodeItem.node.isOrphan;
    if (props.filterMode === 'orphan') return nodeItem.node.isOrphan;
    return true;
  }
  if (nodeItem.type === 'folder' && nodeItem.children) {
    return nodeItem.children.some((c) => matchesFilter(c));
  }
  return true;
}
</script>

<template>
  <template v-if="matchesFilter(item)">
    <!-- 文件夹节点 -->
    <div v-if="item.type === 'folder'" class="select-none">
      <button
        class="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold app-text-sec hover:app-subtle transition cursor-pointer"
        :style="{ paddingLeft: `${8 + (depth || 0) * 14}px` }"
        @click="expanded = !expanded"
      >
        <ChevronDown v-if="expanded" class="w-3.5 h-3.5 shrink-0" />
        <ChevronRight v-else class="w-3.5 h-3.5 shrink-0" />
        <Folder class="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
        <span class="truncate font-mono">{{ item.name }}/</span>
      </button>
      <div v-if="expanded && item.children">
        <DirectoryTreeNode
          v-for="child in item.children"
          :key="child.path"
          :item="child"
          :active-path="activePath"
          :filter-mode="filterMode"
          :depth="(depth || 0) + 1"
          @select="emit('select', $event)"
          @delete="emit('delete', $event)"
        />
      </div>
    </div>

    <!-- 文件节点 -->
    <div
      v-else-if="item.node"
      class="group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-[7px] text-xs cursor-pointer transition mb-0.5 border"
      :class="
        activePath === item.path
          ? 'bg-[#EEF5FF] border-[#B3D7FF] text-[#007AFF] font-semibold dark:bg-blue-950/40 dark:border-blue-700'
          : 'border-transparent app-text hover:app-subtle'
      "
      :style="{ paddingLeft: `${10 + (depth || 0) * 14}px` }"
      @click="emit('select', item.path)"
    >
      <div class="flex items-center gap-1.5 min-w-0">
        <FileCode2
          class="w-3.5 h-3.5 shrink-0"
          :class="activePath === item.path ? 'text-[#007AFF]' : 'app-text-muted'"
        />
        <span class="truncate font-mono">{{ item.name }}</span>
      </div>

      <div class="flex items-center gap-1 shrink-0">
        <span
          v-if="item.node.brokenLinksCount > 0"
          class="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#EF4444] border border-[#FECACA] text-[10px] font-medium"
          :title="`存在 ${item.node.brokenLinksCount} 个未创建目标的断链`"
        >
          断链
        </span>

        <span
          v-if="activePath === item.path"
          class="px-1.5 py-0.5 rounded bg-[#007AFF] text-white text-[10px] font-mono font-semibold"
        >
          v{{ item.node.version }}
        </span>
        <span
          v-else-if="item.node.isOrphan"
          class="px-1.5 py-0.5 rounded bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] text-[10px] font-semibold dark:bg-amber-950/50 dark:border-amber-800"
        >
          孤立
        </span>
        <span
          v-else
          class="px-1.5 py-0.5 rounded app-muted app-text-sec text-[10px]"
        >
          关联
        </span>

        <button
          class="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[#FEE2E2] text-[#EF4444] transition cursor-pointer"
          title="软删除到回收站"
          @click.stop="emit('delete', item.path)"
        >
          <Trash2 class="w-3 h-3" />
        </button>
      </div>
    </div>
  </template>
</template>
