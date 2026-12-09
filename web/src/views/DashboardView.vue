<script setup lang="ts">
import { computed, ref } from 'vue';
import { Search, Plus, Copy, ArrowRight, Package, Edit3, Trash2 } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import { useMcpLogStore } from '../stores/mcpLogStore';
import { copyToClipboard, formatRelativeTime } from '../utils/download';
import TopNavHeader from '../components/TopNavHeader.vue';
import SvgRenderer from '../components/SvgRenderer.vue';
import ProjectModals from '../components/ProjectModals.vue';
import type { ProjectSummary } from '../types';

const appStore = useAppStore();
const projectStore = useProjectStore();
const logStore = useMcpLogStore();

const searchQuery = ref('');
const sortMode = ref<'updated' | 'name' | 'pages'>('updated');

const showCreateEdit = ref(false);
const editingProject = ref<ProjectSummary | null>(null);
const exportProject = ref<ProjectSummary | null>(null);
const deletingProject = ref<ProjectSummary | null>(null);

const filteredProjects = computed(() => {
  const kw = searchQuery.value.trim().toLowerCase();
  const list = projectStore.projects.filter((p) => {
    if (!kw) return true;
    return p.name.toLowerCase().includes(kw) || p.id.toLowerCase().includes(kw);
  });

  return [...list].sort((a, b) => {
    if (sortMode.value === 'name') return a.name.localeCompare(b.name);
    if (sortMode.value === 'pages') return b.pc_count + b.mobile_count - (a.pc_count + a.mobile_count);
    return b.updated_at - a.updated_at;
  });
});

function openCreateModal() {
  editingProject.value = null;
  showCreateEdit.value = true;
}

function openEditModal(project: ProjectSummary) {
  editingProject.value = project;
  showCreateEdit.value = true;
}

async function enterWorkspace(projectId: string) {
  await projectStore.openProject(projectId);
  appStore.pageMode = 'workspace';
}

async function copyEndpoint(text: string) {
  const ok = await copyToClipboard(text);
  appStore.showToast(ok ? `已复制端点 ${text}` : '复制失败', ok ? 'success' : 'error');
}
</script>

<template>
  <div class="min-h-screen flex flex-col bg-[var(--bg-app)]">
    <TopNavHeader />

    <main class="flex-1 max-w-[1440px] w-full mx-auto px-6 py-7 space-y-7">
      <!-- Toolbar Row -->
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div class="flex items-baseline gap-3 flex-wrap">
          <h1 class="text-[22px] font-bold app-text">设计项目 ({{ projectStore.projects.length }})</h1>
          <span class="text-xs app-text-muted">仅支持在前端删除项目 · MCP 工具不可删除项目</span>
        </div>

        <div class="flex items-center gap-2.5 flex-wrap">
          <div class="relative">
            <Search class="w-3.5 h-3.5 app-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              v-model="searchQuery"
              type="text"
              placeholder="搜索项目名称或 ID..."
              class="h-9 w-56 pl-8 pr-3 rounded-lg app-surface border app-border text-xs app-text outline-none focus:border-[#007AFF]"
            />
          </div>

          <select
            v-model="sortMode"
            class="h-9 px-3 rounded-lg app-surface border app-border text-xs app-text outline-none cursor-pointer"
          >
            <option value="updated">按最近更新</option>
            <option value="pages">按页面数量</option>
            <option value="name">按项目名称</option>
          </select>

          <button
            class="h-9 px-4 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-medium flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            @click="openCreateModal"
          >
            <Plus class="w-4 h-4" />
            新建项目
          </button>
        </div>
      </div>

      <!-- Project Cards Grid -->
      <div
        v-if="filteredProjects.length === 0"
        class="app-surface border app-border rounded-xl p-14 text-center space-y-3"
      >
        <div class="text-base font-semibold app-text">
          {{ projectStore.projects.length === 0 ? '还没有任何 GUI 设计项目' : '未找到匹配的项目' }}
        </div>
        <p class="text-xs app-text-sec max-w-md mx-auto">
          点击右上角「+ 新建项目」，或让 AI Agent 通过 MCP 工具 <code class="font-mono text-[#007AFF]">create_project</code> 创建项目并开始绘制 SVG 原型。
        </p>
        <button
          v-if="projectStore.projects.length === 0"
          class="h-9 px-4 rounded-lg bg-[#007AFF] text-white text-xs font-medium cursor-pointer"
          @click="openCreateModal"
        >
          + 立即创建第一个项目
        </button>
      </div>

      <div v-else class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        <div
          v-for="proj in filteredProjects"
          :key="proj.id"
          class="app-surface border app-border rounded-[10px] overflow-hidden flex flex-col shadow-xs hover:shadow-md hover:border-[#B3D7FF] transition"
        >
          <!-- Mini Preview Area -->
          <div
            class="h-[206px] app-subtle border-b app-border p-4 flex items-center justify-center cursor-pointer relative overflow-hidden"
            @click="enterWorkspace(proj.id)"
          >
            <div
              v-if="proj.preview_svg"
              class="w-full h-full bg-white rounded-lg border border-[#D1D5DB] overflow-hidden shadow-xs"
            >
              <SvgRenderer :svg-content="proj.preview_svg" :interactive="false" :fit-container="true" />
            </div>
            <!-- Empty Wireframe Placeholder matching prototype -->
            <div
              v-else
              class="w-full h-full flex items-center justify-center gap-3 opacity-80"
            >
              <div class="w-48 h-32 rounded-lg bg-white dark:bg-slate-800 border border-[#D1D5DB] dark:border-slate-700 p-2.5 flex flex-col gap-2">
                <div class="flex gap-1">
                  <span class="w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
                  <span class="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
                  <span class="w-1.5 h-1.5 rounded-full bg-[#07C160]" />
                </div>
                <div class="flex-1 grid grid-cols-3 gap-1.5">
                  <div class="rounded bg-[#F2F3F5] dark:bg-slate-700" />
                  <div class="col-span-2 rounded bg-[#EEF5FF] dark:bg-blue-950/60 flex items-center justify-center text-[10px] text-[#007AFF]">
                    待 AI 绘稿
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Card Body -->
          <div class="p-5 flex-1 flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-start justify-between gap-2">
                <h2 class="text-base font-bold app-text truncate">{{ proj.name }}</h2>
                <span class="px-2 py-0.5 rounded bg-[#EEF5FF] text-[#007AFF] text-[11px] font-mono font-semibold shrink-0 dark:bg-blue-950/50">
                  v{{ proj.latest_version }} 最新
                </span>
              </div>
              <div class="text-xs font-mono app-text-muted mt-0.5">{{ proj.id }}</div>
              <p v-if="proj.description" class="text-xs app-text-sec mt-1.5 line-clamp-1">
                {{ proj.description }}
              </p>

              <!-- Stats Pills -->
              <div class="flex items-center gap-2 mt-3 flex-wrap text-[11px]">
                <span class="px-2.5 py-1 rounded app-subtle app-text-sec">PC 版 {{ proj.pc_count }} 页</span>
                <span class="px-2.5 py-1 rounded app-subtle app-text-sec">移动版 {{ proj.mobile_count }} 页</span>
                <span
                  class="px-2.5 py-1 rounded font-medium"
                  :class="
                    proj.orphan_count > 0
                      ? 'bg-[#FFFBEB] text-[#D97706] dark:bg-amber-950/40'
                      : 'bg-[#ECFDF3] text-[#07C160] dark:bg-emerald-950/40'
                  "
                >
                  孤立 {{ proj.orphan_count }} 页
                </span>
              </div>

              <div class="text-xs app-text-muted mt-3 flex items-center gap-1.5 truncate">
                <span class="w-1.5 h-1.5 rounded-full bg-[#07C160] shrink-0" />
                <span class="truncate">{{ formatRelativeTime(proj.updated_at) }} · {{ proj.last_activity }}</span>
              </div>
            </div>

            <!-- Action Bar -->
            <div class="pt-3.5 border-t app-border flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2">
                <button
                  class="h-8 px-3 rounded-md bg-[#EEF5FF] hover:bg-[#DCEBFF] text-[#007AFF] font-semibold flex items-center gap-1 transition cursor-pointer dark:bg-blue-950/50"
                  @click="enterWorkspace(proj.id)"
                >
                  进入工作台
                  <ArrowRight class="w-3.5 h-3.5" />
                </button>
                <button
                  class="h-8 px-2 app-text-sec hover:app-text flex items-center gap-1 cursor-pointer"
                  @click="openEditModal(proj)"
                >
                  <Edit3 class="w-3.5 h-3.5" />
                  编辑
                </button>
                <button
                  class="h-8 px-2 app-text-sec hover:app-text flex items-center gap-1 cursor-pointer"
                  @click="exportProject = proj"
                >
                  <Package class="w-3.5 h-3.5" />
                  ZIP
                </button>
              </div>

              <button
                class="h-8 px-2 text-[#EF4444] hover:bg-[#FEF2F2] rounded-md flex items-center gap-1 font-medium cursor-pointer"
                @click="deletingProject = proj"
              >
                <Trash2 class="w-3.5 h-3.5" />
                删除
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom Compact Info Strip -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <!-- Left Panel: MCP 接入端点状态 -->
        <section class="app-surface border app-border rounded-[10px] overflow-hidden shadow-xs">
          <div class="h-[54px] px-5 border-b app-border flex items-center justify-between">
            <h3 class="text-[15px] font-bold app-text">MCP 接入端点与授权状态</h3>
            <div class="flex items-center gap-2">
              <span
                class="px-2.5 py-1 rounded-full text-[11px] font-medium"
                :class="
                  appStore.systemInfo?.authEnabled
                    ? 'bg-[#EEF5FF] text-[#007AFF] dark:bg-blue-950/40'
                    : 'bg-[#ECFDF3] text-[#07C160] dark:bg-emerald-950/40'
                "
              >
                {{
                  appStore.systemInfo?.tokenSource === 'web'
                    ? '● Token 鉴权 (前端配置)'
                    : appStore.systemInfo?.tokenSource === 'env'
                      ? '● Token 鉴权 (环境变量)'
                      : '● 开放访问 (未设 Token)'
                }}
              </span>
              <button
                class="h-7 px-2.5 rounded-md app-subtle border app-border text-[11px] font-medium text-[#007AFF] hover:border-[#007AFF] cursor-pointer"
                @click="appStore.showMcpConfigModal = true"
              >
                配置 Token
              </button>
            </div>
          </div>

          <div class="p-5 space-y-4 text-xs">
            <div>
              <div class="font-semibold app-text-sec mb-1.5">
                基础端点 ({{ appStore.systemInfo?.authEnabled ? '需携带 Bearer Token 或使用下方路径' : '默认允许所有访问' }})
              </div>
              <div class="h-9 px-3 rounded-lg app-subtle border app-border flex items-center justify-between gap-2">
                <span class="font-mono app-text truncate">
                  {{ appStore.systemInfo?.lanEndpoint || 'http://localhost:31209/mcp/gui' }}
                </span>
                <button
                  class="h-6 px-2.5 rounded app-surface border app-border text-[#007AFF] font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                  @click="copyEndpoint(appStore.systemInfo?.lanEndpoint || 'http://localhost:31209/mcp/gui')"
                >
                  <Copy class="w-3 h-3" />
                  复制
                </button>
              </div>
            </div>

            <div>
              <div class="font-semibold app-text-sec mb-1.5">Token 路径访问 (开启鉴权后适用)</div>
              <div class="h-9 px-3 rounded-lg app-subtle border app-border flex items-center justify-between gap-2">
                <span class="font-mono app-text-sec truncate">
                  {{
                    appStore.systemInfo?.authEnabled
                      ? appStore.systemInfo.publicEndpointTemplate
                      : '未设置 Token · 默认允许直接连接基础端点'
                  }}
                </span>
                <button
                  v-if="appStore.systemInfo?.authEnabled"
                  class="h-6 px-2.5 rounded app-surface border app-border text-[#007AFF] font-medium shrink-0 cursor-pointer"
                  @click="
                    copyEndpoint(
                      `${appStore.systemInfo.lanEndpoint}/${appStore.accessToken || appStore.systemInfo.publicTokenMasked}`
                    )
                  "
                >
                  复制
                </button>
              </div>
            </div>

            <div class="pt-1 space-y-1 text-[11px] app-text-muted">
              <div>存储引擎：物理目录 (FS) + node:sqlite · 已启用 XML 合法性强制拦截与软删除回收站</div>
              <div>兼容模式：已内置 stdio 本地桥接脚本 (<code class="font-mono">scripts/mcp-stdio-bridge.mjs</code>)</div>
            </div>
          </div>
        </section>

        <!-- Right Panel: 最近全局动态 -->
        <section class="app-surface border app-border rounded-[10px] overflow-hidden shadow-xs flex flex-col">
          <div class="h-[54px] px-5 border-b app-border flex items-center justify-between">
            <h3 class="text-[15px] font-bold app-text">最近全局动态</h3>
            <button
              class="h-7 px-3 rounded-md bg-[#EEF5FF] text-[#007AFF] text-xs font-medium hover:bg-[#DCEBFF] cursor-pointer dark:bg-blue-950/50"
              @click="appStore.pageMode = 'mcp-logs'"
            >
              查看完整 MCP 日志 →
            </button>
          </div>

          <div class="flex-1 divide-y divide-[var(--border-color)]">
            <div v-if="logStore.recentLogs.length === 0" class="p-10 text-center text-xs app-text-muted">
              暂无全局动态，等待 AI Agent 接入 MCP 调用...
            </div>
            <div
              v-for="item in logStore.recentLogs.slice(0, 5)"
              :key="item.id"
              class="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:app-subtle transition cursor-pointer"
              @click="logStore.selectedLogId = item.id; appStore.pageMode = 'mcp-logs'"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  :class="item.status === 'success' ? 'bg-[#07C160]' : 'bg-[#EF4444]'"
                />
                <span class="font-semibold app-text shrink-0">MCP {{ item.tool_name }}</span>
                <span class="font-mono app-text-sec truncate">{{ item.project_id || '-' }}</span>
              </div>
              <span class="text-[11px] app-text-muted shrink-0">{{ formatRelativeTime(item.created_at) }}</span>
            </div>
          </div>
        </section>
      </div>
    </main>

    <ProjectModals
      :show-create-edit="showCreateEdit"
      :editing-project="editingProject"
      :export-project="exportProject"
      :deleting-project="deletingProject"
      @close-create-edit="showCreateEdit = false"
      @close-export="exportProject = null"
      @close-delete="deletingProject = null"
    />
  </div>
</template>
