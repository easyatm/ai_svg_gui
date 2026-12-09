<script setup lang="ts">
import { ref } from 'vue';
import { useProjectStore } from '../stores/projectStore';
import WorkspaceTopBar from '../components/WorkspaceTopBar.vue';
import TreeWorkspace from '../components/TreeWorkspace.vue';
import TopologyWorkspace from '../components/TopologyWorkspace.vue';
import GalleryWorkspace from '../components/GalleryWorkspace.vue';
import CodeEditorModal from '../components/CodeEditorModal.vue';
import TrashDrawer from '../components/TrashDrawer.vue';
import ProjectModals from '../components/ProjectModals.vue';
import type { ProjectSummary } from '../types';

const projectStore = useProjectStore();
const exportTarget = ref<ProjectSummary | null>(null);

function openExport() {
  if (projectStore.currentProject) {
    exportTarget.value = projectStore.currentProject;
  }
}
</script>

<template>
  <div class="h-screen w-screen flex flex-col overflow-hidden bg-[var(--bg-app)]">
    <WorkspaceTopBar @open-export="openExport" />

    <TreeWorkspace v-if="projectStore.workspaceViewMode === 'tree'" />
    <TopologyWorkspace v-else-if="projectStore.workspaceViewMode === 'topology'" />
    <GalleryWorkspace v-else @open-export="openExport" />

    <CodeEditorModal v-if="projectStore.editorOpen" />
    <TrashDrawer />

    <ProjectModals
      :show-create-edit="false"
      :editing-project="null"
      :export-project="exportTarget"
      :deleting-project="null"
      @close-create-edit="() => {}"
      @close-export="exportTarget = null"
      @close-delete="() => {}"
    />
  </div>
</template>
