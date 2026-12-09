<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ArrowLeft, Search, Trash2, Download, Copy, ArrowUpRight, ChevronDown, ChevronRight } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import { useMcpLogStore } from '../stores/mcpLogStore';
import { api } from '../api/client';
import { copyToClipboard, downloadTextFile, formatBytes, formatDateTime } from '../utils/download';

const appStore = useAppStore();
const projectStore = useProjectStore();
const logStore = useMcpLogStore();

// 记录哪些大字段已被用户手动展开 (`${logId}.${keyPath}`)
const expandedLargeFields = reactive<Record<string, boolean>>({});

const selectedLog = computed(() => {
  return logStore.logs.find((l) => l.id === logStore.selectedLogId) || logStore.logs[0] || null;
});

const totalPages = computed(() => Math.max(1, Math.ceil(logStore.total / logStore.pageSize)));

const toolOptions = [
  'list_projects',
  'create_project',
  'update_project_info',
  'get_project_structure',
  'write_svg',
  'patch_svg',
  'read_svg',
  'rename_or_move_svg',
  'delete_svg',
  'get_design_guidelines'
];

interface JsonNodeEntry {
  key: string;
  value: unknown;
  isLargeString: boolean;
  lineCount: number;
  byteSize: number;
  formattedPreview: string;
}

function parseJsonEntries(jsonStr: string): JsonNodeEntry[] {
  try {
    const obj = JSON.parse(jsonStr);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return [
        {
          key: 'payload',
          value: obj,
          isLargeString: false,
          lineCount: 0,
          byteSize: 0,
          formattedPreview: JSON.stringify(obj, null, 2)
        }
      ];
    }
    return Object.entries(obj).map(([key, val]) => {
      const isLarge =
        typeof val === 'string' && (key === 'svg_content' || key === 'svgContent' || val.length > 260);
      const strVal = typeof val === 'string' ? val : JSON.stringify(val, null, 2);
      return {
        key,
        value: val,
        isLargeString: isLarge,
        lineCount: typeof val === 'string' ? val.split(/\r?\n/).length : 0,
        byteSize: new Blob([strVal]).size,
        formattedPreview: typeof val === 'string' ? val : JSON.stringify(val, null, 2)
      };
    });
  } catch {
    return [
      {
        key: 'raw',
        value: jsonStr,
        isLargeString: jsonStr.length > 300,
        lineCount: jsonStr.split(/\r?\n/).length,
        byteSize: jsonStr.length,
        formattedPreview: jsonStr
      }
    ];
  }
}

const parsedArgsEntries = computed(() =>
  selectedLog.value ? parseJsonEntries(selectedLog.value.arguments_json) : []
);

const parsedResponsePretty = computed(() => {
  if (!selectedLog.value) return '';
  try {
    return JSON.stringify(JSON.parse(selectedLog.value.response_json), null, 2);
  } catch {
    return selectedLog.value.response_json;
  }
});

function extractTargetSummary(log: { tool_name: string; arguments_json: string; project_id: string | null; auth_mode: string }) {
  try {
    const args = JSON.parse(log.arguments_json) as Record<string, unknown>;
    const fp = args.file_path || args.old_path;
    const plat = args.platform;
    if (fp && plat) return `${plat}/${fp} · ${log.auth_mode.toUpperCase()}`;
    if (log.project_id) return `${log.project_id} · ${log.auth_mode.toUpperCase()}`;
  } catch {
    // 忽略 JSON 解析异常
  }
  return `${log.auth_mode.toUpperCase()}`;
}

async function copySelectedJson() {
  if (!selectedLog.value) return;
  const ok = await copyToClipboard(
    JSON.stringify(
      {
        request_id: selectedLog.value.request_id,
        tool_name: selectedLog.value.tool_name,
        arguments: JSON.parse(selectedLog.value.arguments_json || '{}'),
        response: JSON.parse(selectedLog.value.response_json || '{}')
      },
      null,
      2
    )
  );
  appStore.showToast(ok ? '已复制完整调用 JSON' : '复制失败', ok ? 'success' : 'error');
}

function exportLogsJson() {
  downloadTextFile(
    `mcp-logs-${Date.now()}.json`,
    JSON.stringify(logStore.logs, null, 2),
    'application/json;charset=utf-8'
  );
  appStore.showToast('已导出当前页 MCP 日志 JSON');
}

async function handleClearLogs() {
  if (!window.confirm('确定清空全部 MCP 调用历史日志吗？此操作不可撤销。')) return;
  await api.clearMcpLogs();
  appStore.showToast('已清空 MCP 调用日志');
  await Promise.all([logStore.fetchLogs(), logStore.fetchRecentLogs()]);
}

async function jumpToVersion() {
  if (!selectedLog.value || !selectedLog.value.project_id || !selectedLog.value.version_id) return;
  try {
    const verRes = await api.getHistoryVersion(selectedLog.value.project_id, selectedLog.value.version_id);
    const v = verRes.version;
    await projectStore.openProject(v.project_id, v.platform);
    projectStore.selectSvg(v.file_path, true);
    appStore.pageMode = 'workspace';
    projectStore.workspaceViewMode = 'tree';
    projectStore.openEditor(v.id);
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '跳转对应版本失败', 'error');
  }
}

function onFilterChange() {
  logStore.page = 1;
  logStore.fetchLogs();
}

function changePage(next: number) {
  if (next < 1 || next > totalPages.value) return;
  logStore.page = next;
  logStore.fetchLogs();
}

onMounted(() => {
  if (projectStore.projects.length === 0) projectStore.fetchProjects();
  logStore.fetchLogs();
});
</script>

<template>
  <div class="h-screen w-screen flex flex-col overflow-hidden bg-[var(--bg-app)]">
    <!-- Top Header (52px) -->
    <header class="h-[52px] app-surface border-b app-border px-4 flex items-center justify-between gap-3 shrink-0">
      <div class="flex items-center gap-3">
        <button
          class="h-[30px] px-2.5 rounded-md app-subtle border app-border text-xs font-medium app-text hover:app-muted flex items-center gap-1 cursor-pointer"
          @click="appStore.pageMode = 'dashboard'"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          返回项目
        </button>

        <div class="h-4 w-px bg-[var(--border-color)]" />
        <h1 class="text-[15px] font-bold app-text">MCP 调用日志审计台</h1>

        <div class="hidden sm:flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-[#ECFDF3] border border-[#BBF7D0] text-[11px] font-semibold text-[#07C160] dark:bg-emerald-950/40 dark:border-emerald-800">
          <span class="w-2 h-2 rounded-full bg-[#07C160] animate-pulse" />
          实时监听中
        </div>
      </div>

      <div class="flex items-center gap-2">
        <span class="hidden lg:inline px-2.5 py-1 rounded-md app-subtle border app-border text-[11px] font-mono app-text-sec">
          端点: /mcp/gui · 鉴权: /mcp/gui/{token}
        </span>

        <button
          class="h-[30px] px-2.5 rounded-md app-surface border app-border text-xs app-text-sec hover:app-text cursor-pointer"
          @click="logStore.resetFilters()"
        >
          清空筛选
        </button>
        <button
          class="h-[30px] px-2.5 rounded-md app-surface border app-border text-xs text-[#EF4444] hover:bg-[#FEF2F2] flex items-center gap-1 cursor-pointer"
          @click="handleClearLogs"
        >
          <Trash2 class="w-3.5 h-3.5" />
          清空日志
        </button>
        <button
          class="h-[30px] px-3 rounded-md app-surface border app-border text-xs app-text hover:app-subtle flex items-center gap-1 cursor-pointer"
          @click="exportLogsJson"
        >
          <Download class="w-3.5 h-3.5" />
          导出 JSON
        </button>
      </div>
    </header>

    <!-- Filter Bar (52px) -->
    <div class="h-[52px] app-surface border-b app-border px-4 flex items-center justify-between gap-2.5 shrink-0 overflow-x-auto">
      <div class="flex items-center gap-2 shrink-0">
        <select
          v-model="logStore.filterProjectId"
          class="h-7 px-2.5 rounded-md app-subtle border app-border text-xs app-text outline-none cursor-pointer"
          @change="onFilterChange"
        >
          <option value="">项目: 全部项目</option>
          <option v-for="p in projectStore.projects" :key="p.id" :value="p.id">
            {{ p.name }} ({{ p.id }})
          </option>
        </select>

        <select
          v-model="logStore.filterToolName"
          class="h-7 px-2.5 rounded-md app-subtle border app-border text-xs app-text outline-none cursor-pointer"
          @change="onFilterChange"
        >
          <option value="">工具: 全部 MCP Tools</option>
          <option v-for="t in toolOptions" :key="t" :value="t">{{ t }}</option>
        </select>

        <select
          v-model="logStore.filterStatus"
          class="h-7 px-2.5 rounded-md app-subtle border app-border text-xs app-text outline-none cursor-pointer"
          @change="onFilterChange"
        >
          <option value="">状态: 全部</option>
          <option value="success">成功</option>
          <option value="error">错误 / XML 拦截</option>
        </select>

        <select
          v-model="logStore.filterAuthMode"
          class="h-7 px-2.5 rounded-md app-subtle border app-border text-xs app-text outline-none cursor-pointer"
          @change="onFilterChange"
        >
          <option value="">来源: 全部 (开放/Token)</option>
          <option value="open">免鉴权开放访问</option>
          <option value="token">Token 密钥校验</option>
        </select>
      </div>

      <div class="relative shrink-0">
        <Search class="w-3.5 h-3.5 app-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          v-model="logStore.searchQuery"
          type="text"
          placeholder="搜索 request_id、路径或参数..."
          class="h-7 w-64 pl-8 pr-3 rounded-md app-subtle border app-border text-xs app-text outline-none focus:border-[#007AFF]"
          @keydown.enter="onFilterChange"
        />
      </div>
    </div>

    <!-- Split Content: Left Table + Right Inspector -->
    <div class="flex-1 flex min-h-0 overflow-hidden">
      <!-- Left Calls Table (46%) -->
      <section class="w-[46%] min-w-[420px] app-surface border-r app-border flex flex-col min-h-0">
        <div class="h-9 app-subtle border-b app-border px-4 grid grid-cols-12 items-center text-[11px] font-semibold app-text-sec shrink-0">
          <div class="col-span-2">时间</div>
          <div class="col-span-3">MCP 工具</div>
          <div class="col-span-4">目标路径 / 来源</div>
          <div class="col-span-2">状态</div>
          <div class="col-span-1 text-right">耗时</div>
        </div>

        <div class="flex-1 overflow-y-auto">
          <div v-if="logStore.logs.length === 0" class="py-16 text-center text-xs app-text-muted">
            暂无符合条件的 MCP 调用记录
          </div>

          <div
            v-for="row in logStore.logs"
            :key="row.id"
            class="h-14 px-4 grid grid-cols-12 items-center border-b app-border cursor-pointer transition relative text-xs"
            :class="
              selectedLog?.id === row.id
                ? 'bg-[#EEF5FF] dark:bg-blue-950/35'
                : 'hover:app-subtle'
            "
            @click="logStore.selectedLogId = row.id"
          >
            <div
              v-if="selectedLog?.id === row.id"
              class="absolute left-0 top-0 bottom-0 w-[3px] bg-[#007AFF]"
            />

            <div class="col-span-2 font-mono text-[11px] app-text-sec">
              {{ formatDateTime(row.created_at, true) }}
            </div>

            <div class="col-span-3 pr-2">
              <span
                class="inline-block px-2 py-0.5 rounded text-[11px] font-mono font-semibold truncate max-w-full"
                :class="
                  selectedLog?.id === row.id
                    ? 'app-surface text-[#007AFF]'
                    : 'app-muted app-text'
                "
              >
                {{ row.tool_name }}
              </span>
            </div>

            <div class="col-span-4 pr-2 font-mono text-[11px] app-text truncate">
              {{ extractTargetSummary(row) }}
            </div>

            <div class="col-span-2">
              <span
                v-if="row.status === 'success'"
                class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#ECFDF3] text-[#07C160] dark:bg-emerald-950/40"
              >
                ✓ 成功
              </span>
              <span
                v-else
                class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FEF2F2] text-[#EF4444] dark:bg-red-950/40"
              >
                ✗ 拦截/错误
              </span>
            </div>

            <div class="col-span-1 text-right font-mono text-[11px] app-text-muted">
              {{ row.duration_ms }}ms
            </div>
          </div>
        </div>

        <!-- Pagination -->
        <div class="h-12 app-subtle border-t app-border px-4 flex items-center justify-between text-[11px] shrink-0">
          <span class="app-text-sec">
            共 {{ logStore.total }} 条调用记录 · SQLite (node:sqlite) · 第 {{ logStore.page }} / {{ totalPages }} 页
          </span>
          <div class="flex items-center gap-1.5">
            <button
              :disabled="logStore.page <= 1"
              class="h-6 px-2.5 rounded app-surface border app-border app-text disabled:opacity-40 cursor-pointer"
              @click="changePage(logStore.page - 1)"
            >
              上一页
            </button>
            <button
              :disabled="logStore.page >= totalPages"
              class="h-6 px-2.5 rounded app-surface border app-border app-text disabled:opacity-40 cursor-pointer"
              @click="changePage(logStore.page + 1)"
            >
              下一页
            </button>
          </div>
        </div>
      </section>

      <!-- Right Structured JSON Inspector -->
      <section class="flex-1 overflow-y-auto p-5">
        <div v-if="!selectedLog" class="h-full flex items-center justify-center text-xs app-text-muted">
          点击左侧任意一条 MCP 调用记录查看详情
        </div>

        <div v-else class="app-surface border app-border rounded-[10px] p-5 space-y-5 shadow-xs">
          <!-- Detail Header -->
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-2.5 flex-wrap">
              <span class="px-2.5 py-1 rounded-md bg-[#EEF5FF] text-[#007AFF] text-xs font-mono font-semibold dark:bg-blue-950/40">
                {{ selectedLog.tool_name }}
              </span>
              <span class="text-xs font-mono font-semibold app-text">{{ selectedLog.request_id }}</span>
              <span class="text-xs font-mono app-text-muted">
                {{ formatDateTime(selectedLog.created_at) }} · {{ selectedLog.duration_ms }}ms
              </span>
            </div>

            <div class="flex items-center gap-2">
              <button
                class="h-7 px-3 rounded-md app-surface border app-border text-xs app-text hover:app-subtle flex items-center gap-1 cursor-pointer"
                @click="copySelectedJson"
              >
                <Copy class="w-3 h-3" />
                复制 JSON
              </button>

              <button
                v-if="selectedLog.version_id && selectedLog.project_id"
                class="h-7 px-3 rounded-md bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                @click="jumpToVersion"
              >
                跳转到对应版本
                <ArrowUpRight class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <!-- Metadata Strip -->
          <div class="app-subtle border app-border rounded-lg px-3.5 py-2.5 flex flex-wrap items-center gap-6 text-[11px]">
            <span class="app-text-sec">
              来源 IP:
              <strong class="font-mono app-text ml-1">
                {{ selectedLog.source_ip || '127.0.0.1' }} ({{ selectedLog.auth_mode === 'token' ? 'Token 校验' : '开放免鉴权' }})
              </strong>
            </span>
            <span class="app-text-sec">
              协议: <strong class="font-mono app-text ml-1">Streamable HTTP</strong>
            </span>
            <span class="app-text-sec">
              状态:
              <strong
                class="ml-1"
                :class="selectedLog.status === 'success' ? 'text-[#07C160]' : 'text-[#EF4444]'"
              >
                {{ selectedLog.status === 'success' ? '✓ 执行成功' : '✗ 失败 / 已拦截' }}
              </strong>
            </span>
          </div>

          <!-- Error Alert if any -->
          <div
            v-if="selectedLog.error_message"
            class="rounded-lg bg-[#FEF2F2] border border-[#FECACA] dark:bg-red-950/40 dark:border-red-800 p-3 text-xs text-[#DC2626] dark:text-red-300 font-mono whitespace-pre-wrap"
          >
            {{ selectedLog.error_message }}
          </div>

          <!-- Request Parameters -->
          <div>
            <div class="text-xs font-bold app-text mb-2">Request Parameters (格式化入参)</div>
            <div class="rounded-lg app-subtle border app-border p-3.5 font-mono text-xs space-y-2 overflow-x-auto">
              <div v-if="parsedArgsEntries.length === 0" class="app-text-muted">{}</div>
              <div v-for="entry in parsedArgsEntries" :key="entry.key" class="leading-relaxed">
                <span class="text-[#0550AE] dark:text-sky-400">"{{ entry.key }}"</span>:
                <template v-if="entry.isLargeString">
                  <button
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#EEF5FF] border border-[#B3D7FF] text-[#007AFF] text-[11px] font-sans font-medium cursor-pointer hover:bg-[#DCEBFF] ml-1 dark:bg-blue-950/50 dark:border-blue-700"
                    @click="expandedLargeFields[`${selectedLog.id}.${entry.key}`] = !expandedLargeFields[`${selectedLog.id}.${entry.key}`]"
                  >
                    <component
                      :is="expandedLargeFields[`${selectedLog.id}.${entry.key}`] ? ChevronDown : ChevronRight"
                      class="w-3.5 h-3.5"
                    />
                    📦 折叠大字段: {{ entry.key }} · {{ entry.lineCount }} 行 · {{ formatBytes(entry.byteSize) }} |
                    {{ expandedLargeFields[`${selectedLog.id}.${entry.key}`] ? '点击收起' : '点击展开' }}
                  </button>
                  <button
                    class="ml-2 text-[11px] font-sans app-text-sec hover:text-[#007AFF] underline cursor-pointer"
                    @click="copyToClipboard(entry.formattedPreview).then(() => appStore.showToast(`已复制 ${entry.key}`))"
                  >
                    复制字段
                  </button>
                  <pre
                    v-if="expandedLargeFields[`${selectedLog.id}.${entry.key}`]"
                    class="mt-2 p-3 rounded-md app-surface border app-border text-[11px] app-text whitespace-pre-wrap break-all max-h-80 overflow-y-auto"
                  >{{ entry.formattedPreview }}</pre>
                </template>
                <template v-else>
                  <span class="text-[#0A3069] dark:text-emerald-300 whitespace-pre-wrap break-all ml-1">{{
                    typeof entry.value === 'string' ? JSON.stringify(entry.value) : entry.formattedPreview
                  }}</span>
                </template>
              </div>
            </div>
          </div>

          <!-- Response Result -->
          <div>
            <div class="text-xs font-bold app-text mb-2">Response Result (格式化出参)</div>
            <pre class="rounded-lg app-subtle border app-border p-3.5 font-mono text-xs app-text whitespace-pre-wrap break-all overflow-x-auto max-h-80 overflow-y-auto">{{ parsedResponsePretty }}</pre>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
