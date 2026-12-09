import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api } from '../api/client';
import type {
  PlatformStructure,
  PlatformType,
  ProjectSummary,
  StructureNode,
  SvgTrashRecord,
  SvgVersionRecord,
  WorkspaceViewMode
} from '../types';

export const useProjectStore = defineStore('project', () => {
  const projects = ref<ProjectSummary[]>([]);
  const loadingProjects = ref(false);

  const currentProjectId = ref<string | null>(null);
  const currentPlatform = ref<PlatformType>('pc');
  const workspaceViewMode = ref<WorkspaceViewMode>('tree');

  const structure = ref<PlatformStructure | null>(null);
  const loadingStructure = ref(false);

  // 交互浏览历史栈（支持浏览器式前进 / 后退）
  const activeSvgPath = ref<string | null>(null);
  const navHistory = ref<string[]>([]);
  const navCursor = ref<number>(-1);

  // 源码分屏编辑器状态
  const editorOpen = ref(false);
  const editorInitialHistoryVersionId = ref<number | null>(null);

  // 回收站抽屉状态
  const trashOpen = ref(false);
  const trashItems = ref<SvgTrashRecord[]>([]);

  // 当前文件历史版本列表
  const currentHistory = ref<SvgVersionRecord[]>([]);

  const currentProject = computed(
    () => projects.value.find((p) => p.id === currentProjectId.value) || null
  );

  const activeNode = computed<StructureNode | null>(() => {
    if (!structure.value || !activeSvgPath.value) return null;
    return structure.value.nodes.find((n) => n.path === activeSvgPath.value) || null;
  });

  const canGoBack = computed(() => navCursor.value > 0);
  const canGoForward = computed(() => navCursor.value >= 0 && navCursor.value < navHistory.value.length - 1);

  async function fetchProjects() {
    loadingProjects.value = true;
    try {
      const res = await api.listProjects();
      projects.value = res.projects;
    } finally {
      loadingProjects.value = false;
    }
  }

  async function openProject(
    projectId: string,
    preferredPlatform?: PlatformType,
    initialSvgPath?: string | null
  ) {
    currentProjectId.value = projectId;
    if (projects.value.length === 0) {
      await fetchProjects();
    }
    const proj = projects.value.find((p) => p.id === projectId);
    if (preferredPlatform) {
      currentPlatform.value = preferredPlatform;
    } else if (proj && proj.pc_count === 0 && proj.mobile_count > 0) {
      currentPlatform.value = 'mobile';
    } else {
      currentPlatform.value = 'pc';
    }
    navHistory.value = initialSvgPath ? [initialSvgPath] : [];
    navCursor.value = initialSvgPath ? 0 : -1;
    activeSvgPath.value = initialSvgPath || null;
    await Promise.all([fetchStructure(), fetchTrash()]);
  }

  async function switchPlatform(platform: PlatformType) {
    if (currentPlatform.value === platform && structure.value) return;
    currentPlatform.value = platform;
    navHistory.value = [];
    navCursor.value = -1;
    activeSvgPath.value = null;
    await fetchStructure();
  }

  async function fetchStructure() {
    if (!currentProjectId.value) return;
    loadingStructure.value = true;
    try {
      const res = await api.getStructure(currentProjectId.value, currentPlatform.value);
      structure.value = res.structure;

      const nodes = res.structure.nodes;
      if (nodes.length === 0) {
        activeSvgPath.value = null;
        currentHistory.value = [];
        return;
      }

      // 若当前选中的文件依然存在则保持选中，否则自动定位入口页或第一个文件
      const stillExists = activeSvgPath.value && nodes.some((n) => n.path === activeSvgPath.value);
      if (!stillExists) {
        const entry =
          nodes.find((n) => n.path === 'index.svg' || n.path === 'home.svg') ||
          nodes.find((n) => n.path.endsWith('/index.svg') || n.path.endsWith('/home.svg')) ||
          nodes[0];
        selectSvg(entry.path, true);
      } else {
        await fetchCurrentHistory();
      }
    } finally {
      loadingStructure.value = false;
    }
  }

  async function fetchCurrentHistory() {
    if (!currentProjectId.value || !activeSvgPath.value) {
      currentHistory.value = [];
      return;
    }
    try {
      const res = await api.getSvgHistory(
        currentProjectId.value,
        currentPlatform.value,
        activeSvgPath.value
      );
      currentHistory.value = res.versions;
    } catch {
      currentHistory.value = [];
    }
  }

  function selectSvg(filePath: string, pushHistory = true) {
    if (pushHistory) {
      if (navHistory.value[navCursor.value] !== filePath) {
        const nextStack = navHistory.value.slice(0, navCursor.value + 1);
        nextStack.push(filePath);
        navHistory.value = nextStack;
        navCursor.value = nextStack.length - 1;
      }
    }
    activeSvgPath.value = filePath;
    fetchCurrentHistory();
  }

  function goBack() {
    if (!canGoBack.value) return;
    navCursor.value--;
    activeSvgPath.value = navHistory.value[navCursor.value];
    fetchCurrentHistory();
  }

  function goForward() {
    if (!canGoForward.value) return;
    navCursor.value++;
    activeSvgPath.value = navHistory.value[navCursor.value];
    fetchCurrentHistory();
  }

  async function fetchTrash() {
    if (!currentProjectId.value) return;
    try {
      const res = await api.listTrash(currentProjectId.value);
      trashItems.value = res.items;
    } catch {
      trashItems.value = [];
    }
  }

  function openEditor(historyVersionId?: number | null) {
    editorInitialHistoryVersionId.value = historyVersionId ?? null;
    editorOpen.value = true;
  }

  return {
    projects,
    loadingProjects,
    currentProjectId,
    currentProject,
    currentPlatform,
    workspaceViewMode,
    structure,
    loadingStructure,
    activeSvgPath,
    activeNode,
    navHistory,
    navCursor,
    canGoBack,
    canGoForward,
    editorOpen,
    editorInitialHistoryVersionId,
    trashOpen,
    trashItems,
    currentHistory,
    fetchProjects,
    openProject,
    switchPlatform,
    fetchStructure,
    fetchCurrentHistory,
    selectSvg,
    goBack,
    goForward,
    fetchTrash,
    openEditor
  };
});
