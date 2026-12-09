<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { xml } from '@codemirror/lang-xml';
import { oneDark } from '@codemirror/theme-one-dark';
import { diffLines } from 'diff';
import { ArrowLeft, CheckCircle2, AlertCircle, ShieldCheck, Copy, Download, RotateCcw, GitCompare, Save } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import { api } from '../api/client';
import { copyToClipboard, downloadTextFile, formatDateTime } from '../utils/download';
import SvgRenderer from './SvgRenderer.vue';
import MobileShell from './MobileShell.vue';
import type { SvgVersionDetail } from '../types';

const appStore = useAppStore();
const projectStore = useProjectStore();

const editorHostRef = ref<HTMLElement | null>(null);
let editorView: EditorView | null = null;

const codeText = ref('');
const commitMessage = ref('');
const saving = ref(false);
const diffMode = ref(false);
const previewScale = ref(0.85);
const comparedVersion = ref<SvgVersionDetail | null>(null);
const previewingVersion = ref<SvgVersionDetail | null>(null);
const loadingVersion = ref(false);

const activeNode = computed(() => projectStore.activeNode);
const historyList = computed(() => projectStore.currentHistory);

const displayedPreviewSvg = computed(() => {
  if (previewingVersion.value) return previewingVersion.value.svgContent;
  return codeText.value;
});

// 前端实时 XML 语法预检
const clientXmlCheck = computed(() => {
  const txt = codeText.value;
  if (!txt.trim()) return { valid: false, msg: 'SVG 源码为空' };
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(txt, 'application/xml');
    const errNode = doc.querySelector('parsererror');
    if (errNode) {
      return { valid: false, msg: 'XML 语法错误，请检查标签闭合' };
    }
    if (!doc.documentElement || doc.documentElement.localName !== 'svg') {
      return { valid: false, msg: `根节点必须为 <svg>` };
    }
    return { valid: true, msg: 'XML 校验通过' };
  } catch {
    return { valid: false, msg: 'XML 解析异常' };
  }
});

const lineCount = computed(() => (codeText.value ? codeText.value.split(/\r?\n/).length : 0));

const diffHunks = computed(() => {
  if (!diffMode.value || !comparedVersion.value) return [];
  const changes = diffLines(comparedVersion.value.svgContent, codeText.value);
  return changes.map((part, idx) => ({
    id: idx,
    added: Boolean(part.added),
    removed: Boolean(part.removed),
    value: part.value
  }));
});

function buildEditor(initialDoc: string) {
  if (!editorHostRef.value) return;
  if (editorView) {
    editorView.destroy();
    editorView = null;
  }

  const extensions = [
    basicSetup,
    lineNumbers(),
    xml(),
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        codeText.value = update.state.doc.toString();
      }
    }),
    EditorView.theme({
      '&': { height: '100%', fontSize: '12.5px' },
      '.cm-scroller': {
        overflow: 'auto',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
      }
    })
  ];

  if (appStore.theme === 'dark') {
    extensions.push(oneDark);
  }

  editorView = new EditorView({
    state: EditorState.create({
      doc: initialDoc,
      extensions
    }),
    parent: editorHostRef.value
  });
}

function setEditorContent(nextCode: string) {
  codeText.value = nextCode;
  if (editorView) {
    editorView.dispatch({
      changes: { from: 0, to: editorView.state.doc.length, insert: nextCode }
    });
  }
}

function formatXmlPretty() {
  const raw = codeText.value.trim();
  if (!raw) return;
  try {
    const reg = /(>)(<)(\/*)/g;
    const xmlStr = raw.replace(reg, '$1\n$2$3');
    let pad = 0;
    const lines = xmlStr.split('\n');
    const formatted = lines
      .map((line) => {
        const trimmed = line.trim();
        let indent = 0;
        if (trimmed.match(/^<\/\w/)) {
          if (pad > 0) pad -= 1;
        } else if (trimmed.match(/^<\w[^>]*[^/]>.*$/) && !trimmed.match(/<\/\w+>$/)) {
          indent = 1;
        }
        const res = '  '.repeat(pad) + trimmed;
        pad += indent;
        return res;
      })
      .join('\n');
    setEditorContent(formatted);
    appStore.showToast('已完成 XML 缩进格式化', 'info');
  } catch {
    appStore.showToast('格式化失败，请先修正 XML 语法', 'error');
  }
}

async function handleSave() {
  if (!projectStore.currentProjectId || !activeNode.value) return;
  saving.value = true;
  try {
    const res = await api.saveSvg(projectStore.currentProjectId, {
      platform: projectStore.currentPlatform,
      path: activeNode.value.path,
      svgContent: codeText.value,
      commitMessage: commitMessage.value.trim() || '前端源码编辑器手动修改'
    });
    commitMessage.value = '';
    appStore.showToast(`已保存为新版本 v${res.version}`);
    await Promise.all([projectStore.fetchStructure(), projectStore.fetchProjects()]);
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '保存失败', 'error');
  } finally {
    saving.value = false;
  }
}

async function previewHistoryVersion(versionId: number, idx: number) {
  if (!projectStore.currentProjectId) return;
  if (idx === 0) {
    previewingVersion.value = null;
    diffMode.value = false;
    return;
  }
  loadingVersion.value = true;
  try {
    const res = await api.getHistoryVersion(projectStore.currentProjectId, versionId);
    previewingVersion.value = res.version;
    diffMode.value = false;
    appStore.showToast(`正在预览历史版本 v${res.version.version}`, 'info');
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '读取历史版本失败', 'error');
  } finally {
    loadingVersion.value = false;
  }
}

async function selectHistoryForDiff(versionId: number) {
  if (!projectStore.currentProjectId) return;
  loadingVersion.value = true;
  try {
    const res = await api.getHistoryVersion(projectStore.currentProjectId, versionId);
    comparedVersion.value = res.version;
    previewingVersion.value = null;
    diffMode.value = true;
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '读取历史版本失败', 'error');
  } finally {
    loadingVersion.value = false;
  }
}

async function loadHistoryToEditor(versionId: number, versionNum: number) {
  if (!projectStore.currentProjectId) return;
  try {
    const res = await api.getHistoryVersion(projectStore.currentProjectId, versionId);
    setEditorContent(res.version.svgContent);
    diffMode.value = false;
    appStore.showToast(`已载入 v${versionNum} 内容到编辑器（保存后将生成新版本）`, 'info');
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '载入失败', 'error');
  }
}

async function handleRollback(versionId: number, versionNum: number) {
  if (!projectStore.currentProjectId || !activeNode.value) return;
  try {
    const res = await api.rollbackSvg(projectStore.currentProjectId, {
      platform: projectStore.currentPlatform,
      path: activeNode.value.path,
      versionId
    });
    appStore.showToast(`已无损回滚至 v${versionNum}，生成全新版本 v${res.version}`);
    diffMode.value = false;
    previewingVersion.value = null;
    await projectStore.fetchStructure();
    if (projectStore.activeNode) {
      setEditorContent(projectStore.activeNode.svgContent);
    }
  } catch (err) {
    appStore.showToast(err instanceof Error ? err.message : '回滚失败', 'error');
  }
}

async function toggleDiffMode() {
  if (diffMode.value) {
    diffMode.value = false;
    return;
  }
  const target = historyList.value[1] || historyList.value[0];
  if (!target) {
    appStore.showToast('暂无可对比的历史版本', 'info');
    return;
  }
  await selectHistoryForDiff(target.id);
}

async function handleCopy() {
  const ok = await copyToClipboard(codeText.value);
  appStore.showToast(ok ? '已复制当前源码' : '复制失败', ok ? 'success' : 'error');
}

function handleDownload() {
  if (!activeNode.value) return;
  downloadTextFile(activeNode.value.name, codeText.value);
}

onMounted(async () => {
  const initial = activeNode.value?.svgContent || '';
  codeText.value = initial;
  buildEditor(initial);
  if (projectStore.editorInitialHistoryVersionId) {
    await selectHistoryForDiff(projectStore.editorInitialHistoryVersionId);
    projectStore.editorInitialHistoryVersionId = null;
  }
});

watch(
  () => appStore.theme,
  () => {
    buildEditor(codeText.value);
  }
);

watch(
  () => activeNode.value?.path,
  (nextPath, prevPath) => {
    if (nextPath && nextPath !== prevPath && activeNode.value) {
      setEditorContent(activeNode.value.svgContent);
      comparedVersion.value = null;
      previewingVersion.value = null;
      diffMode.value = false;
    }
  }
);

onBeforeUnmount(() => {
  if (editorView) {
    editorView.destroy();
    editorView = null;
  }
});
</script>

<template>
  <div class="fixed inset-0 z-50 bg-[var(--bg-app)] flex flex-col overflow-hidden">
    <!-- Top Editor Bar (52px) -->
    <header class="h-[52px] app-surface border-b app-border px-4 flex items-center justify-between gap-3 shrink-0">
      <div class="flex items-center gap-2.5 min-w-0">
        <button
          class="h-[30px] px-2.5 rounded-md app-subtle border app-border text-xs font-medium app-text hover:app-muted flex items-center gap-1 cursor-pointer shrink-0"
          @click="projectStore.editorOpen = false"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          返回预览
        </button>

        <div class="h-4 w-px bg-[var(--border-color)] shrink-0" />

        <span class="text-[13px] font-semibold font-mono app-text truncate">
          {{ projectStore.currentPlatform }} / {{ activeNode?.path }}
        </span>

        <span
          class="hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0"
          :class="
            clientXmlCheck.valid
              ? 'bg-[#ECFDF3] border-[#BBF7D0] text-[#07C160] dark:bg-emerald-950/40 dark:border-emerald-800'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#EF4444] dark:bg-red-950/40 dark:border-red-800'
          "
        >
          <CheckCircle2 v-if="clientXmlCheck.valid" class="w-3 h-3" />
          <AlertCircle v-else class="w-3 h-3" />
          {{ clientXmlCheck.msg }}
        </span>

        <span class="hidden xl:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full app-subtle border app-border text-[11px] app-text-sec shrink-0">
          <ShieldCheck class="w-3 h-3 text-[#007AFF]" />
          沙箱: 已禁 &lt;script&gt;
        </span>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <input
          v-model="commitMessage"
          type="text"
          placeholder="变更说明 (可选)..."
          class="hidden lg:block h-[30px] w-44 px-2.5 rounded-md app-subtle border app-border text-xs app-text outline-none focus:border-[#007AFF]"
        />

        <button
          class="h-[30px] px-2.5 rounded-md app-surface border app-border text-xs app-text hover:app-subtle cursor-pointer hidden sm:block"
          @click="formatXmlPretty"
        >
          格式化 XML
        </button>

        <button
          class="h-[30px] px-2.5 rounded-md border text-xs flex items-center gap-1 cursor-pointer transition"
          :class="
            diffMode
              ? 'bg-[#EEF5FF] border-[#B3D7FF] text-[#007AFF] font-semibold dark:bg-blue-950/40'
              : 'app-surface app-border app-text hover:app-subtle'
          "
          @click="toggleDiffMode"
        >
          <GitCompare class="w-3.5 h-3.5" />
          Diff 对比模式
        </button>

        <button
          :disabled="saving"
          class="h-[30px] px-3.5 rounded-md bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          @click="handleSave"
        >
          <Save class="w-3.5 h-3.5" />
          {{ saving ? '保存中...' : `保存为新版本 (v${(activeNode?.version || 0) + 1})` }}
        </button>
      </div>
    </header>

    <!-- 3-Pane Body -->
    <div class="flex-1 flex min-h-0 overflow-hidden">
      <!-- Left Pane: CodeMirror 6 (40%) -->
      <section class="w-[42%] min-w-[360px] app-surface border-r app-border flex flex-col min-h-0">
        <div class="h-[34px] app-subtle border-b app-border px-3 flex items-center justify-between text-[11px] shrink-0">
          <span class="font-semibold app-text-sec">SVG 源码编辑器 (CodeMirror 6)</span>
          <span class="font-mono app-text-muted">UTF-8 · {{ lineCount }} 行</span>
        </div>

        <div ref="editorHostRef" class="flex-1 min-h-0 overflow-hidden" />

        <div class="h-[30px] app-subtle border-t app-border px-3 flex items-center justify-between text-[11px] app-text-sec font-mono shrink-0">
          <span>实时预览已开启 · XML 强校验</span>
          <span>{{ codeText.length }} 字符</span>
        </div>
      </section>

      <!-- Center Pane: Live Preview OR Diff Viewer -->
      <section class="flex-1 flex flex-col min-w-0 min-h-0 stage-dots">
        <div class="px-4 pt-3 pb-1 shrink-0">
          <div class="h-[38px] app-surface border app-border rounded-[9px] px-3 flex items-center justify-between text-xs">
            <div class="flex items-center gap-2">
              <span class="font-semibold app-text">
                <template v-if="diffMode">源码 Diff 对比 (对比 v{{ comparedVersion?.version || '?' }})</template>
                <template v-else-if="previewingVersion">
                  历史版本图片预览 (v{{ previewingVersion.version }})
                </template>
                <template v-else>实时渲染预览</template>
              </span>
              <span v-if="!diffMode" class="font-mono text-[11px] app-text-muted">
                {{ Math.round(previewScale * 100) }}%
              </span>
              <button
                v-if="!diffMode && previewingVersion"
                class="h-6 px-2 rounded bg-[#EEF5FF] text-[#007AFF] text-[11px] font-medium hover:bg-[#DCEBFF] cursor-pointer dark:bg-blue-950/50"
                @click="previewingVersion = null"
              >
                回到实时预览
              </button>
            </div>

            <div class="flex items-center gap-1.5">
              <template v-if="!diffMode">
                <button
                  class="px-2 h-6 rounded app-subtle text-[11px] app-text-sec hover:app-text cursor-pointer"
                  @click="previewScale = Math.max(0.4, Number((previewScale - 0.1).toFixed(2)))"
                >
                  −
                </button>
                <button
                  class="px-2 h-6 rounded app-subtle text-[11px] app-text-sec hover:app-text cursor-pointer"
                  @click="previewScale = Math.min(1.5, Number((previewScale + 0.1).toFixed(2)))"
                >
                  +
                </button>
              </template>
              <button
                class="h-6 px-2.5 rounded app-subtle text-[11px] app-text hover:app-muted flex items-center gap-1 cursor-pointer"
                @click="handleCopy"
              >
                <Copy class="w-3 h-3" />
                复制源码
              </button>
              <button
                class="h-6 px-2.5 rounded app-subtle text-[11px] app-text hover:app-muted flex items-center gap-1 cursor-pointer"
                @click="handleDownload"
              >
                <Download class="w-3 h-3" />
                下载
              </button>
            </div>
          </div>
        </div>

        <!-- Diff Mode View -->
        <div v-if="diffMode" class="flex-1 overflow-auto p-4">
          <div class="app-surface border app-border rounded-xl overflow-hidden shadow-xs">
            <div class="px-4 py-2.5 app-subtle border-b app-border flex items-center justify-between text-xs">
              <span>
                基准快照：<strong class="font-mono text-[#007AFF]">v{{ comparedVersion?.version }}</strong>
                （{{ comparedVersion?.author === 'ai_mcp' ? 'MCP AI' : '前端编辑' }} ·
                {{ comparedVersion ? formatDateTime(comparedVersion.created_at) : '' }}）
              </span>
              <span class="app-text-muted">右侧：当前编辑器实时内容</span>
            </div>
            <div v-if="loadingVersion" class="p-8 text-center text-xs app-text-muted">加载历史版本对比中...</div>
            <div v-else class="font-mono text-xs leading-relaxed overflow-x-auto">
              <div
                v-for="hunk in diffHunks"
                :key="hunk.id"
                class="px-4 py-0.5 whitespace-pre-wrap break-all border-b border-transparent"
                :class="{
                  'bg-[#ECFDF3] text-[#065F46] dark:bg-emerald-950/50 dark:text-emerald-300': hunk.added,
                  'bg-[#FEF2F2] text-[#991B1B] dark:bg-red-950/50 dark:text-red-300': hunk.removed,
                  'app-text-sec': !hunk.added && !hunk.removed
                }"
              >
                <span class="inline-block w-5 select-none opacity-60">{{ hunk.added ? '+' : hunk.removed ? '-' : ' ' }}</span>{{ hunk.value }}
              </div>
            </div>
          </div>
        </div>

        <!-- Live SVG Preview -->
        <div v-else class="flex-1 overflow-auto p-5 flex items-start justify-center">
          <div
            class="origin-top transition-transform duration-100"
            :style="{ transform: `scale(${previewScale})` }"
          >
            <MobileShell v-if="projectStore.currentPlatform === 'mobile'">
              <SvgRenderer :svg-content="displayedPreviewSvg" :interactive="false" />
            </MobileShell>
            <div v-else class="bg-white rounded-lg shadow-md border border-[#D8DCE3] overflow-hidden">
              <SvgRenderer :svg-content="displayedPreviewSvg" :interactive="false" />
            </div>
          </div>
        </div>
      </section>

      <!-- Right Pane: History Snapshots (310px) -->
      <aside class="w-[310px] shrink-0 app-surface border-l app-border flex flex-col min-h-0">
        <div class="p-4 border-b app-border shrink-0">
          <h3 class="text-sm font-bold app-text">历史版本快照 ({{ historyList.length }})</h3>
          <p class="text-[11px] app-text-muted mt-0.5">集中存储于 data/history · 物理目录保持纯净</p>
        </div>

        <div class="flex-1 overflow-y-auto p-3.5 space-y-3">
          <div
            v-for="(ver, idx) in historyList"
            :key="ver.id"
            class="rounded-lg border p-3 transition cursor-pointer"
            :class="
              previewingVersion?.id === ver.id || (!previewingVersion && !diffMode && idx === 0)
                ? 'bg-[#EEF5FF]/80 border-[#007AFF] ring-1 ring-[#007AFF]/40 dark:bg-blue-950/40 dark:border-blue-600'
                : 'app-surface app-border hover:border-[#B3D7FF]'
            "
            @click="previewHistoryVersion(ver.id, idx)"
          >
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <div class="flex items-center gap-1.5">
                <span
                  class="px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold"
                  :class="
                    previewingVersion?.id === ver.id || (!previewingVersion && !diffMode && idx === 0)
                      ? 'bg-[#007AFF] text-white'
                      : 'app-muted app-text'
                  "
                >
                  v{{ ver.version }}
                </span>
                <span class="text-xs font-semibold app-text">
                  {{ ver.author === 'ai_mcp' ? 'MCP AI' : '前端手动编辑' }}
                </span>
                <span
                  v-if="previewingVersion?.id === ver.id"
                  class="text-[10px] text-[#007AFF] font-semibold"
                >
                  预览中
                </span>
              </div>
              <span class="text-[11px] font-mono app-text-muted">{{ formatDateTime(ver.created_at, true) }}</span>
            </div>

            <div class="text-xs app-text-sec mb-2.5 leading-snug">
              {{ ver.commit_message || '无变更说明' }}
            </div>

            <div class="flex items-center gap-1.5">
              <span
                v-if="idx === 0"
                class="px-2 py-1 rounded app-surface border border-[#B3D7FF] text-[11px] text-[#007AFF] font-semibold"
              >
                当前版本
              </span>
              <button
                class="h-6 px-2 rounded app-subtle border app-border text-[11px] app-text hover:border-[#007AFF] cursor-pointer"
                @click.stop="selectHistoryForDiff(ver.id)"
              >
                Diff
              </button>
              <button
                v-if="idx > 0"
                class="h-6 px-2 rounded app-subtle border app-border text-[11px] app-text hover:border-[#007AFF] cursor-pointer"
                @click.stop="loadHistoryToEditor(ver.id, ver.version)"
              >
                载入编辑
              </button>
              <button
                v-if="idx > 0"
                class="h-6 px-2 rounded app-surface border app-border text-[11px] text-[#007AFF] hover:bg-[#EEF5FF] flex items-center gap-1 cursor-pointer"
                @click.stop="handleRollback(ver.id, ver.version)"
              >
                <RotateCcw class="w-3 h-3" />
                回滚到此版
              </button>
            </div>
          </div>

          <!-- 无损回滚说明 -->
          <div class="rounded-lg app-subtle border app-border p-3 text-[11px] app-text-sec space-y-1">
            <div class="font-semibold app-text">无损回滚说明</div>
            <p class="leading-relaxed">
              回滚操作将基于历史快照生成全新版本号 (v{{ (activeNode?.version || 0) + 1 }})，完整保留所有中间修改记录，不会覆盖任何历史快照。
            </p>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>
