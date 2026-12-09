<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { X, Download, AlertTriangle, Copy, PackageCheck, Globe, KeyRound, ShieldCheck, RotateCcw } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import { api } from '../api/client';
import { copyToClipboard } from '../utils/download';
import type { ProjectSummary } from '../types';

const props = defineProps<{
  showCreateEdit: boolean;
  editingProject: ProjectSummary | null;
  exportProject: ProjectSummary | null;
  deletingProject: ProjectSummary | null;
}>();

const emit = defineEmits<{
  (e: 'closeCreateEdit'): void;
  (e: 'closeExport'): void;
  (e: 'closeDelete'): void;
}>();

const appStore = useAppStore();
const projectStore = useProjectStore();

const form = reactive({
  id: '',
  name: '',
  description: '',
  pc_viewport: '1440x900',
  mobile_viewport: '390x844'
});
const submitting = ref(false);
const deleteConfirmText = ref('');
const exportMode = ref<'html' | 'pure' | 'preview'>('html');

const tokenInput = ref('');
const savingToken = ref(false);

watch(
  () => [props.showCreateEdit, props.editingProject],
  () => {
    if (props.showCreateEdit) {
      if (props.editingProject) {
        form.id = props.editingProject.id;
        form.name = props.editingProject.name;
        form.description = props.editingProject.description;
        form.pc_viewport = props.editingProject.pc_viewport;
        form.mobile_viewport = props.editingProject.mobile_viewport;
      } else {
        form.id = '';
        form.name = '';
        form.description = '';
        form.pc_viewport = '1440x900';
        form.mobile_viewport = '390x844';
      }
    }
  }
);

watch(
  () => props.deletingProject,
  () => {
    deleteConfirmText.value = '';
  }
);

watch(
  () => appStore.showMcpConfigModal,
  (open) => {
    if (open) {
      tokenInput.value = '';
      appStore.fetchSystemInfo();
    }
  }
);

async function submitProjectForm() {
  if (!form.name.trim()) {
    appStore.showToast('请输入项目名称', 'error');
    return;
  }
  submitting.value = true;
  try {
    if (props.editingProject) {
      await api.updateProject(props.editingProject.id, {
        name: form.name,
        description: form.description,
        pc_viewport: form.pc_viewport,
        mobile_viewport: form.mobile_viewport
      });
      appStore.showToast('项目信息已更新');
    } else {
      await api.createProject({
        id: form.id.trim() || undefined,
        name: form.name,
        description: form.description,
        pc_viewport: form.pc_viewport,
        mobile_viewport: form.mobile_viewport
      });
      appStore.showToast('项目已创建');
    }
    await projectStore.fetchProjects();
    emit('closeCreateEdit');
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '保存失败', 'error');
  } finally {
    submitting.value = false;
  }
}

function triggerZipDownload() {
  if (!props.exportProject) return;
  const tokenParam = appStore.accessToken ? `&token=${encodeURIComponent(appStore.accessToken)}` : '';
  const url = `/api/projects/${encodeURIComponent(props.exportProject.id)}/export?mode=${exportMode.value}${tokenParam}`;
  const a = document.createElement('a');
  a.href = url;
  a.download =
    exportMode.value === 'html'
      ? `${props.exportProject.id}.html`
      : `${props.exportProject.id}_${exportMode.value}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  const label =
    exportMode.value === 'html'
      ? '单文件 HTML 离线预览'
      : exportMode.value === 'preview'
        ? 'ZIP 含离线预览器'
        : 'ZIP 纯净 SVG';
  appStore.showToast(`正在导出 ${props.exportProject.name} (${label})`);
  emit('closeExport');
}

async function confirmDeleteProject() {
  if (!props.deletingProject) return;
  submitting.value = true;
  try {
    await api.deleteProject(props.deletingProject.id);
    if (projectStore.currentProjectId === props.deletingProject.id) {
      projectStore.currentProjectId = null;
      appStore.pageMode = 'dashboard';
    }
    appStore.showToast(`已彻底删除项目 ${props.deletingProject.name}`);
    await projectStore.fetchProjects();
    emit('closeDelete');
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '删除失败', 'error');
  } finally {
    submitting.value = false;
  }
}

async function handleSaveWebToken() {
  const next = tokenInput.value.trim();
  if (!next) {
    appStore.showToast('请输入非空的访问 Token，或点击“关闭鉴权”', 'error');
    return;
  }
  savingToken.value = true;
  try {
    const info = await api.updateSystemToken({ token: next });
    appStore.setAccessToken(next, true);
    appStore.systemInfo = info;
    appStore.authRequired = info.authEnabled;
    appStore.authenticated = true;
    tokenInput.value = '';
    appStore.showToast('已保存前端 Token（优先于环境变量），并同步保存到本地浏览器');
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '保存失败', 'error');
  } finally {
    savingToken.value = false;
  }
}

async function handleDisableAuth() {
  savingToken.value = true;
  try {
    const info = await api.updateSystemToken({ token: '' });
    appStore.setAccessToken('', false);
    appStore.systemInfo = info;
    appStore.authRequired = false;
    appStore.authenticated = true;
    appStore.showToast('已关闭 Token 鉴权，当前默认允许所有访问');
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '操作失败', 'error');
  } finally {
    savingToken.value = false;
  }
}

async function handleResetToEnv() {
  savingToken.value = true;
  try {
    const info = await api.updateSystemToken({ resetToEnv: true });
    appStore.systemInfo = info;
    appStore.authRequired = info.authEnabled;
    if (!info.authEnabled) {
      appStore.setAccessToken('', false);
      appStore.authenticated = true;
      appStore.showToast('已清除前端覆盖，当前环境变量未配置 Token，允许所有访问');
    } else {
      // 如果环境变量有 token 且与当前本地保存不同，将退回到输入弹窗
      await appStore.checkAuthStatus();
      appStore.showToast('已恢复为环境变量 MCP_PUBLIC_TOKEN 配置', 'info');
    }
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '操作失败', 'error');
  } finally {
    savingToken.value = false;
  }
}

const mcpHttpConfigSnippet = computed(() => {
  const base = appStore.systemInfo?.lanEndpoint || 'http://localhost:31209/mcp/gui';
  const url = appStore.systemInfo?.authEnabled
    ? `${base}/${appStore.accessToken || '<你的Token>'}`
    : base;
  return JSON.stringify(
    {
      mcpServers: {
        'ai-svg-gui': { url }
      }
    },
    null,
    2
  );
});

const mcpStdioConfigSnippet = computed(() => {
  const cfg: Record<string, unknown> = {
    command: 'node',
    args: ['scripts/mcp-stdio-bridge.mjs']
  };
  if (appStore.systemInfo?.authEnabled) {
    cfg.env = {
      MCP_ACCESS_TOKEN: appStore.accessToken || '<你的Token>'
    };
  }
  return JSON.stringify({ mcpServers: { 'ai-svg-gui-stdio': cfg } }, null, 2);
});
</script>

<template>
  <!-- 1. 新建 / 编辑项目弹窗 -->
  <div
    v-if="showCreateEdit"
    class="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
    @click.self="emit('closeCreateEdit')"
  >
    <div class="app-surface border app-border rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
      <div class="h-12 px-5 border-b app-border flex items-center justify-between">
        <h3 class="text-sm font-bold app-text">
          {{ editingProject ? '编辑项目信息' : '新建 GUI 设计项目' }}
        </h3>
        <button class="app-text-sec hover:app-text cursor-pointer" @click="emit('closeCreateEdit')">
          <X class="w-4 h-4" />
        </button>
      </div>

      <form class="p-5 space-y-4 text-xs" @submit.prevent="submitProjectForm">
        <div>
          <label class="block font-semibold app-text mb-1.5">项目名称 *</label>
          <input
            v-model="form.name"
            type="text"
            placeholder="例如：智联家居控制端"
            class="w-full h-9 px-3 rounded-lg app-subtle border app-border app-text outline-none focus:border-[#007AFF]"
          />
        </div>

        <div v-if="!editingProject">
          <label class="block font-semibold app-text mb-1.5">项目 Slug ID (可选)</label>
          <input
            v-model="form.id"
            type="text"
            placeholder="留空自动生成，如 smart-home"
            class="w-full h-9 px-3 rounded-lg app-subtle border app-border app-text font-mono outline-none focus:border-[#007AFF]"
          />
        </div>

        <div>
          <label class="block font-semibold app-text mb-1.5">项目描述 / 设计背景</label>
          <textarea
            v-model="form.description"
            rows="2"
            placeholder="简要描述产品定位与交互风格..."
            class="w-full p-3 rounded-lg app-subtle border app-border app-text outline-none focus:border-[#007AFF] resize-none"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold app-text mb-1.5">PC 默认视口</label>
            <input
              v-model="form.pc_viewport"
              type="text"
              class="w-full h-9 px-3 rounded-lg app-subtle border app-border app-text font-mono outline-none focus:border-[#007AFF]"
            />
          </div>
          <div>
            <label class="block font-semibold app-text mb-1.5">移动端默认视口</label>
            <input
              v-model="form.mobile_viewport"
              type="text"
              class="w-full h-9 px-3 rounded-lg app-subtle border app-border app-text font-mono outline-none focus:border-[#007AFF]"
            />
          </div>
        </div>

        <div class="pt-2 flex justify-end gap-2">
          <button
            type="button"
            class="h-9 px-4 rounded-lg app-subtle border app-border app-text font-medium cursor-pointer"
            @click="emit('closeCreateEdit')"
          >
            取消
          </button>
          <button
            type="submit"
            :disabled="submitting"
            class="h-9 px-5 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white font-medium cursor-pointer"
          >
            {{ submitting ? '提交中...' : editingProject ? '保存修改' : '创建项目' }}
          </button>
        </div>
      </form>
    </div>
  </div>

  <!-- 2. 打包下载 ZIP 弹窗 -->
  <div
    v-if="exportProject"
    class="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
    @click.self="emit('closeExport')"
  >
    <div class="app-surface border app-border rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
      <div class="h-12 px-5 border-b app-border flex items-center justify-between">
        <h3 class="text-sm font-bold app-text">打包导出项目 — {{ exportProject.name }}</h3>
        <button class="app-text-sec hover:app-text cursor-pointer" @click="emit('closeExport')">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-3 text-xs">
        <label
          class="flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition"
          :class="
            exportMode === 'html'
              ? 'bg-[#EEF5FF] border-[#007AFF] dark:bg-blue-950/40'
              : 'app-subtle app-border'
          "
        >
          <input v-model="exportMode" type="radio" value="html" class="mt-0.5 accent-[#007AFF]" />
          <div>
            <div class="font-semibold app-text flex items-center gap-1.5">
              <Globe class="w-3.5 h-3.5 text-[#007AFF]" />
              单文件 HTML 离线预览器 (.html · 推荐)
            </div>
            <p class="app-text-sec mt-1 leading-relaxed">
              直接打包为单个独立的 <code class="font-mono">.html</code> 文件，内嵌全部 PC/移动端 SVG（含 iPhone 16 Pro 壳体与跳链），无需解压即可发给他人双击离线打开预览。
            </p>
          </div>
        </label>

        <label
          class="flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition"
          :class="
            exportMode === 'preview'
              ? 'bg-[#EEF5FF] border-[#007AFF] dark:bg-blue-950/40'
              : 'app-subtle app-border'
          "
        >
          <input v-model="exportMode" type="radio" value="preview" class="mt-0.5 accent-[#007AFF]" />
          <div>
            <div class="font-semibold app-text flex items-center gap-1.5">
              <Globe class="w-3.5 h-3.5 text-[#07C160]" />
              ZIP 压缩包（SVG 源文件 + 离线 index.html）
            </div>
            <p class="app-text-sec mt-1 leading-relaxed">
              包含纯净 <code class="font-mono">pc/</code> 与 <code class="font-mono">mobile/</code> 物理 SVG 文件，并在根目录附带独立离线 <code class="font-mono">index.html</code> 预览器。
            </p>
          </div>
        </label>

        <label
          class="flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition"
          :class="
            exportMode === 'pure'
              ? 'bg-[#EEF5FF] border-[#007AFF] dark:bg-blue-950/40'
              : 'app-subtle app-border'
          "
        >
          <input v-model="exportMode" type="radio" value="pure" class="mt-0.5 accent-[#007AFF]" />
          <div>
            <div class="font-semibold app-text flex items-center gap-1.5">
              <PackageCheck class="w-3.5 h-3.5 text-[#646A73]" />
              ZIP 压缩包（仅纯净 SVG 文件）
            </div>
            <p class="app-text-sec mt-1 leading-relaxed">
              仅打包 <code class="font-mono">pc/</code> 和 <code class="font-mono">mobile/</code> 物理 SVG 文件，自动排除所有历史快照与回收站数据。
            </p>
          </div>
        </label>

        <div class="pt-3 flex justify-end gap-2">
          <button
            class="h-9 px-4 rounded-lg app-subtle border app-border app-text font-medium cursor-pointer"
            @click="emit('closeExport')"
          >
            取消
          </button>
          <button
            class="h-9 px-5 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] text-white font-medium flex items-center gap-1.5 cursor-pointer"
            @click="triggerZipDownload"
          >
            <Download class="w-3.5 h-3.5" />
            {{ exportMode === 'html' ? '下载单文件 HTML' : '开始下载 ZIP' }}
          </button>
        </div>
      </div>
    </div>
  </div>

  <!-- 3. 删除项目二次确认弹窗 -->
  <div
    v-if="deletingProject"
    class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    @click.self="emit('closeDelete')"
  >
    <div class="app-surface border app-border rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
      <div class="p-5 space-y-4">
        <div class="flex items-start gap-3">
          <div class="w-9 h-9 rounded-full bg-[#FEF2F2] text-[#EF4444] flex items-center justify-center shrink-0">
            <AlertTriangle class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm font-bold app-text">确认永久删除项目「{{ deletingProject.name }}」？</h3>
            <p class="text-xs app-text-sec mt-1 leading-relaxed">
              删除操作将同步清除物理目录 (<code class="font-mono">pc/</code>, <code class="font-mono">mobile/</code>)、全部历史快照与回收站记录，且不可恢复。
            </p>
          </div>
        </div>

        <div class="text-xs">
          <label class="block app-text-sec mb-1.5">
            请输入项目 ID <code class="font-mono font-bold text-[#EF4444]">{{ deletingProject.id }}</code> 以确认删除：
          </label>
          <input
            v-model="deleteConfirmText"
            type="text"
            :placeholder="deletingProject.id"
            class="w-full h-9 px-3 rounded-lg app-subtle border app-border font-mono app-text outline-none focus:border-[#EF4444]"
          />
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <button
            class="h-9 px-4 rounded-lg app-subtle border app-border text-xs app-text font-medium cursor-pointer"
            @click="emit('closeDelete')"
          >
            取消
          </button>
          <button
            :disabled="submitting || deleteConfirmText !== deletingProject.id"
            class="h-9 px-4 rounded-lg bg-[#EF4444] hover:bg-[#DC2626] disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
            @click="confirmDeleteProject"
          >
            {{ submitting ? '删除中...' : '确认永久删除' }}
          </button>
        </div>
      </div>
    </div>
  </div>

  <!-- 4. 访问授权 Token 配置 & MCP 接入指南弹窗 -->
  <div
    v-if="appStore.showMcpConfigModal"
    class="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
    @click.self="appStore.showMcpConfigModal = false"
  >
    <div class="app-surface border app-border rounded-xl shadow-2xl w-full max-w-xl overflow-hidden">
      <div class="h-12 px-5 border-b app-border flex items-center justify-between">
        <h3 class="text-sm font-bold app-text">访问授权 Token 与 MCP 接入配置</h3>
        <button class="app-text-sec hover:app-text cursor-pointer" @click="appStore.showMcpConfigModal = false">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-5 text-xs max-h-[82vh] overflow-y-auto">
        <!-- 访问 Token 配置区 -->
        <div class="rounded-xl app-subtle border app-border p-4 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="font-bold app-text flex items-center gap-1.5">
              <ShieldCheck class="w-4 h-4 text-[#007AFF]" />
              访问授权模式（前端配置优先于环境变量）
            </div>
            <span
              class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
              :class="
                appStore.systemInfo?.authEnabled
                  ? 'bg-[#EEF5FF] text-[#007AFF] dark:bg-blue-950/50'
                  : 'bg-[#ECFDF3] text-[#07C160] dark:bg-emerald-950/50'
              "
            >
              <template v-if="appStore.systemInfo?.tokenSource === 'web'">
                前端配置 Token 生效中 ({{ appStore.systemInfo.publicTokenMasked }})
              </template>
              <template v-else-if="appStore.systemInfo?.tokenSource === 'env'">
                环境变量 Token 生效中 ({{ appStore.systemInfo.publicTokenMasked }})
              </template>
              <template v-else>
                未设置 Token · 默认允许所有访问
              </template>
            </span>
          </div>

          <p class="text-[11px] app-text-sec leading-relaxed">
            开启 Token 后，访问前端工作台、REST API、WebSocket 及 MCP 端点均需验证该密钥（前端输入后自动保存至浏览器本地存储 <code class="font-mono">localStorage</code>）。
          </p>

          <div class="flex items-center gap-2">
            <div class="relative flex-1">
              <KeyRound class="w-3.5 h-3.5 app-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                v-model="tokenInput"
                type="password"
                placeholder="输入新的访问 Token（留空可点击右侧关闭鉴权）..."
                class="w-full h-9 pl-8 pr-3 rounded-lg app-surface border app-border app-text font-mono outline-none focus:border-[#007AFF]"
              />
            </div>
            <button
              :disabled="savingToken"
              class="h-9 px-3.5 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white font-medium shrink-0 cursor-pointer"
              @click="handleSaveWebToken"
            >
              保存 Token
            </button>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <button
              v-if="appStore.systemInfo?.authEnabled"
              :disabled="savingToken"
              class="h-7 px-3 rounded-md app-surface border border-[#FECACA] text-[#EF4444] hover:bg-[#FEF2F2] text-[11px] font-medium cursor-pointer"
              @click="handleDisableAuth"
            >
              关闭鉴权（允许所有访问）
            </button>
            <button
              v-if="appStore.systemInfo?.webOverrideActive"
              :disabled="savingToken"
              class="h-7 px-3 rounded-md app-surface border app-border app-text-sec hover:app-text text-[11px] flex items-center gap-1 cursor-pointer"
              @click="handleResetToEnv"
            >
              <RotateCcw class="w-3 h-3" />
              恢复环境变量默认 ({{ appStore.systemInfo.envTokenConfigured ? '已配置' : '未配置' }})
            </button>
          </div>
        </div>

        <!-- MCP 客户端配置区 -->
        <div>
          <div class="font-semibold app-text mb-1.5">1. Streamable HTTP 接入配置</div>
          <div class="relative">
            <pre class="p-3 rounded-lg app-subtle border app-border font-mono text-[11px] app-text overflow-x-auto">{{ mcpHttpConfigSnippet }}</pre>
            <button
              class="absolute top-2 right-2 h-6 px-2 rounded app-surface border app-border text-[11px] text-[#007AFF] flex items-center gap-1 cursor-pointer"
              @click="copyToClipboard(mcpHttpConfigSnippet).then(() => appStore.showToast('已复制 Streamable HTTP 配置'))"
            >
              <Copy class="w-3 h-3" />
              复制
            </button>
          </div>
        </div>

        <div>
          <div class="font-semibold app-text mb-1.5">2. Stdio 兼容桥接（适配仅支持 stdio 的客户端）</div>
          <div class="relative">
            <pre class="p-3 rounded-lg app-subtle border app-border font-mono text-[11px] app-text overflow-x-auto">{{ mcpStdioConfigSnippet }}</pre>
            <button
              class="absolute top-2 right-2 h-6 px-2 rounded app-surface border app-border text-[11px] text-[#007AFF] flex items-center gap-1 cursor-pointer"
              @click="copyToClipboard(mcpStdioConfigSnippet).then(() => appStore.showToast('已复制 Stdio 桥接配置'))"
            >
              <Copy class="w-3 h-3" />
              复制
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
