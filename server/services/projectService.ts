import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import archiver from 'archiver';
import { getDb } from '../db.js';
import { config } from '../config.js';
import { assertValidProjectId, getPlatformRoot, getProjectRoot } from '../utils/pathGuard.js';
import { parseSvgMetadata } from '../utils/linkParser.js';
import { wsHub } from './wsHub.js';

export interface ProjectRow {
  id: string;
  name: string;
  description: string;
  pc_viewport: string;
  mobile_viewport: string;
  created_at: number;
  updated_at: number;
}

export interface ProjectSummary extends ProjectRow {
  pc_count: number;
  mobile_count: number;
  orphan_count: number;
  latest_version: number;
  last_activity: string;
  preview_svg: string | null;
}

/**
 * 递归收集指定目录下的所有 .svg 文件相对路径
 */
function collectSvgFiles(rootDir: string, currentDir = rootDir): string[] {
  if (!fs.existsSync(currentDir)) return [];
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSvgFiles(rootDir, full));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.svg')) {
      results.push(path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
  results.sort();
  return results;
}

/**
 * 统计单个端的 SVG 数量、孤立页面数并挑选首个代表性 SVG 作为封面缩略图
 */
function inspectPlatformQuickStats(rootDir: string): {
  files: string[];
  orphanCount: number;
  firstPreviewSvg: string | null;
} {
  const files = collectSvgFiles(rootDir);
  if (files.length === 0) {
    return { files: [], orphanCount: 0, firstPreviewSvg: null };
  }
  const fileSet = new Set(files);
  const inDegreeMap = new Map<string, number>();
  const outDegreeMap = new Map<string, number>();
  for (const f of files) {
    inDegreeMap.set(f, 0);
    outDegreeMap.set(f, 0);
  }

  let firstPreviewSvg: string | null = null;
  const preferredEntry = files.find(
    (f) => f === 'index.svg' || f === 'home.svg' || f.endsWith('/index.svg') || f.endsWith('/home.svg')
  ) || files[0];

  for (const rel of files) {
    try {
      const content = fs.readFileSync(path.join(rootDir, ...rel.split('/')), 'utf8');
      if (rel === preferredEntry) {
        firstPreviewSvg = content;
      }
      const meta = parseSvgMetadata(content, rel, fileSet);
      outDegreeMap.set(rel, meta.links.length);
      for (const link of meta.links) {
        if (link.resolvedPath && fileSet.has(link.resolvedPath)) {
          inDegreeMap.set(link.resolvedPath, (inDegreeMap.get(link.resolvedPath) ?? 0) + 1);
        }
      }
    } catch {
      // 忽略单文件读取异常
    }
  }

  let orphanCount = 0;
  for (const rel of files) {
    if ((inDegreeMap.get(rel) ?? 0) === 0 && (outDegreeMap.get(rel) ?? 0) === 0) {
      orphanCount++;
    }
  }

  return { files, orphanCount, firstPreviewSvg };
}

/**
 * 生成安全的项目 slug ID
 */
function generateProjectId(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const suffix = crypto.randomBytes(3).toString('hex');
  return ascii ? `${ascii}-${suffix}` : `proj-${suffix}`;
}

/**
 * 获取所有项目列表及页面统计信息
 */
export function listProjects(): ProjectSummary[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all() as unknown as ProjectRow[];

  return rows.map((row) => {
    const pcStats = inspectPlatformQuickStats(getPlatformRoot(row.id, 'pc'));
    const mobileStats = inspectPlatformQuickStats(getPlatformRoot(row.id, 'mobile'));

    const latestVerRow = db
      .prepare('SELECT MAX(version) AS max_ver FROM svg_versions WHERE project_id = ?')
      .get(row.id) as { max_ver: number | null } | undefined;

    const latestCommitRow = db
      .prepare(
        'SELECT author, commit_message, file_path, created_at FROM svg_versions WHERE project_id = ? ORDER BY created_at DESC, id DESC LIMIT 1'
      )
      .get(row.id) as
      | { author: string; commit_message: string; file_path: string; created_at: number }
      | undefined;

    let lastActivity = '暂无设计文件';
    if (latestCommitRow) {
      const sourceLabel = latestCommitRow.author === 'ai_mcp' ? 'MCP' : '前端编辑';
      lastActivity = `${sourceLabel} 更新 ${latestCommitRow.file_path}`;
    }

    return {
      ...row,
      pc_count: pcStats.files.length,
      mobile_count: mobileStats.files.length,
      orphan_count: pcStats.orphanCount + mobileStats.orphanCount,
      latest_version: Number(latestVerRow?.max_ver ?? 0),
      last_activity: lastActivity,
      preview_svg: pcStats.firstPreviewSvg || mobileStats.firstPreviewSvg
    };
  });
}

/**
 * 获取单个项目详情
 */
export function getProjectById(projectId: string): ProjectSummary {
  const safeId = assertValidProjectId(projectId);
  const db = getDb();
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(safeId) as ProjectRow | undefined;
  if (!row) {
    throw new Error(`项目 "${safeId}" 不存在`);
  }

  const pcStats = inspectPlatformQuickStats(getPlatformRoot(row.id, 'pc'));
  const mobileStats = inspectPlatformQuickStats(getPlatformRoot(row.id, 'mobile'));
  const latestVerRow = db
    .prepare('SELECT MAX(version) AS max_ver FROM svg_versions WHERE project_id = ?')
    .get(row.id) as { max_ver: number | null } | undefined;

  return {
    ...row,
    pc_count: pcStats.files.length,
    mobile_count: mobileStats.files.length,
    orphan_count: pcStats.orphanCount + mobileStats.orphanCount,
    latest_version: Number(latestVerRow?.max_ver ?? 0),
    last_activity: '',
    preview_svg: pcStats.firstPreviewSvg || mobileStats.firstPreviewSvg
  };
}

/**
 * 创建新项目并初始化 pc/ 和 mobile/ 物理目录
 */
export function createProject(input: {
  id?: string;
  name: string;
  description?: string;
  pc_viewport?: string;
  mobile_viewport?: string;
}): ProjectSummary {
  const name = (input.name || '').trim();
  if (!name) {
    throw new Error('项目名称不能为空');
  }

  const projectId = input.id?.trim() ? assertValidProjectId(input.id.trim()) : generateProjectId(name);
  const db = getDb();

  const existing = db.prepare('SELECT id FROM projects WHERE id = ?').get(projectId);
  if (existing) {
    throw new Error(`项目 ID "${projectId}" 已存在`);
  }

  const now = Date.now();
  const description = (input.description ?? '').trim();
  const pcViewport = (input.pc_viewport || '1440x900').trim();
  const mobileViewport = (input.mobile_viewport || '390x844').trim();

  fs.mkdirSync(getPlatformRoot(projectId, 'pc'), { recursive: true });
  fs.mkdirSync(getPlatformRoot(projectId, 'mobile'), { recursive: true });

  db.prepare(`
    INSERT INTO projects (id, name, description, pc_viewport, mobile_viewport, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(projectId, name, description, pcViewport, mobileViewport, now, now);

  const created = getProjectById(projectId);
  wsHub.broadcast('PROJECT_UPDATED', { action: 'create', project: created });
  return created;
}

/**
 * 更新项目基本信息
 */
export function updateProjectInfo(
  projectId: string,
  input: {
    name?: string;
    description?: string;
    pc_viewport?: string;
    mobile_viewport?: string;
  }
): ProjectSummary {
  const existing = getProjectById(projectId);
  const db = getDb();
  const now = Date.now();

  const nextName = input.name !== undefined ? input.name.trim() : existing.name;
  if (!nextName) {
    throw new Error('项目名称不能为空');
  }
  const nextDesc = input.description !== undefined ? input.description.trim() : existing.description;
  const nextPcVp = input.pc_viewport !== undefined ? input.pc_viewport.trim() : existing.pc_viewport;
  const nextMobileVp = input.mobile_viewport !== undefined ? input.mobile_viewport.trim() : existing.mobile_viewport;

  db.prepare(`
    UPDATE projects
    SET name = ?, description = ?, pc_viewport = ?, mobile_viewport = ?, updated_at = ?
    WHERE id = ?
  `).run(nextName, nextDesc, nextPcVp, nextMobileVp, now, existing.id);

  const updated = getProjectById(existing.id);
  wsHub.broadcast('PROJECT_UPDATED', { action: 'update', project: updated });
  return updated;
}

/**
 * 仅允许由前端调用：彻底删除项目及其物理文件、历史快照与回收站记录
 */
export function deleteProject(projectId: string): { deleted: true; projectId: string } {
  const existing = getProjectById(projectId);
  const db = getDb();

  db.prepare('DELETE FROM svg_versions WHERE project_id = ?').run(existing.id);
  db.prepare('DELETE FROM svg_trash WHERE project_id = ?').run(existing.id);
  db.prepare('DELETE FROM projects WHERE id = ?').run(existing.id);

  const dirsToRemove = [
    getProjectRoot(existing.id),
    path.join(config.historyDir, existing.id),
    path.join(config.trashDir, existing.id)
  ];
  for (const dir of dirsToRemove) {
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  wsHub.broadcast('PROJECT_UPDATED', { action: 'delete', projectId: existing.id });
  return { deleted: true, projectId: existing.id };
}

/**
 * 生成供离线预览的单文件 HTML 交互预览器（含 iPhone 16 Pro 壳体与 SVG 原生跳链）
 */
function buildOfflinePreviewHtml(
  project: ProjectSummary,
  pcSvgs: Array<{ path: string; content: string }>,
  mobileSvgs: Array<{ path: string; content: string }>
): string {
  const payload = {
    projectName: project.name,
    projectId: project.id,
    pc: pcSvgs,
    mobile: mobileSvgs
  };
  const jsonEscaped = JSON.stringify(payload).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(project.name)} — 离线 SVG 交互预览器</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; background: #EBEEF2; color: #1F2329; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
    header { height: 52px; background: #fff; border-bottom: 1px solid #E5E7EB; padding: 0 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-shrink: 0; }
    .row { display: flex; align-items: center; gap: 8px; }
    .seg { background: #F2F3F5; border-radius: 8px; padding: 3px; display: flex; gap: 2px; }
    .seg button { border: 0; background: transparent; padding: 5px 12px; border-radius: 6px; font-size: 12px; cursor: pointer; color: #646A73; font-weight: 500; }
    .seg button.active { background: #fff; color: #007AFF; font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,0.06); }
    .btn { height: 30px; padding: 0 10px; border-radius: 6px; border: 1px solid #E5E7EB; background: #fff; color: #1F2329; font-size: 12px; cursor: pointer; }
    .btn:hover:not(:disabled) { background: #F7F8FA; }
    .btn.primary { background: #007AFF; border-color: #007AFF; color: #fff; }
    .btn.primary:hover { background: #0066D6; }
    .btn.active { background: #EEF5FF; border-color: #B3D7FF; color: #007AFF; font-weight: 600; }
    .btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .main { flex: 1; display: flex; min-height: 0; }
    aside { width: 260px; background: #fff; border-right: 1px solid #E5E7EB; overflow-y: auto; padding: 12px; flex-shrink: 0; }
    .file-item { display: block; width: 100%; text-align: left; padding: 7px 10px; border-radius: 6px; border: 0; background: transparent; font-size: 12px; font-family: ui-monospace, monospace; color: #1F2329; cursor: pointer; margin-bottom: 2px; word-break: break-all; }
    .file-item:hover { background: #F7F8FA; }
    .file-item.active { background: #EEF5FF; color: #007AFF; font-weight: 600; }
    .stage-wrap { flex: 1; overflow: auto; display: flex; align-items: flex-start; justify-content: center; padding: 24px; background-color: #E5E8ED; background-image: radial-gradient(#CBD2DC 1px, transparent 1px); background-size: 20px 20px; }
    .stage-scale { transform-origin: top center; transition: transform 0.15s ease; }
    .stage-pc { background: #fff; border-radius: 10px; box-shadow: 0 8px 30px rgba(0,0,0,0.08); border: 1px solid #D8DCE3; overflow: hidden; }
    .stage-pc svg { display: block; max-width: 100%; height: auto; }
    /* iPhone 16 Pro Shell */
    .iphone-wrap { position: relative; display: inline-block; padding: 0 4px; }
    .iphone-btn-l1, .iphone-btn-l2, .iphone-btn-l3, .iphone-btn-r { position: absolute; background: linear-gradient(180deg, #D4D0C8, #8E8A82, #B8B4AC); }
    .iphone-btn-l1 { left: 1px; top: 128px; width: 3px; height: 26px; border-radius: 2px 0 0 2px; }
    .iphone-btn-l2 { left: 1px; top: 174px; width: 3px; height: 48px; border-radius: 2px 0 0 2px; }
    .iphone-btn-l3 { left: 1px; top: 234px; width: 3px; height: 48px; border-radius: 2px 0 0 2px; }
    .iphone-btn-r { right: 1px; top: 198px; width: 3px; height: 72px; border-radius: 0 2px 2px 0; }
    .iphone-frame { border-radius: 54px; padding: 3px; background: linear-gradient(145deg, #D8D4CC 0%, #9E9A92 22%, #7D7971 50%, #B8B4AC 78%, #EAE7E1 100%); box-shadow: 0 24px 56px rgba(15,23,42,0.28), 0 4px 14px rgba(0,0,0,0.14); }
    .iphone-bezel { border-radius: 51px; background: #0B0C0E; padding: 8px; }
    .iphone-screen { position: relative; width: 390px; min-height: 844px; max-height: 844px; border-radius: 43px; background: #fff; overflow-y: auto; overflow-x: hidden; scrollbar-width: none; -ms-overflow-style: none; }
    .iphone-screen::-webkit-scrollbar { display: none; }
    .iphone-island-wrap { position: sticky; top: 10px; z-index: 20; display: flex; justify-content: center; pointer-events: none; height: 0; overflow: visible; }
    .iphone-island { width: 104px; height: 28px; border-radius: 999px; background: #090A0C; display: flex; align-items: center; justify-content: flex-end; padding-right: 10px; }
    .iphone-cam { width: 12px; height: 12px; border-radius: 999px; background: radial-gradient(circle at 38% 38%, #1E2B4A 0%, #0D1322 55%, #05070B 100%); }
    .iphone-slot { width: 100%; min-height: 844px; }
    .iphone-slot svg { width: 100% !important; height: auto !important; display: block; }
    .iphone-home-wrap { position: sticky; bottom: 7px; z-index: 20; display: flex; justify-content: center; pointer-events: none; height: 0; overflow: visible; }
    .iphone-home { width: 132px; height: 4.5px; transform: translateY(-5px); border-radius: 999px; background: rgba(0,0,0,0.25); }
    .hotspots a, .hotspots [data-action="back"] { outline: 2px dashed #007AFF; outline-offset: 2px; }
    svg a, svg [data-action="back"] { cursor: pointer; }
    .empty { color: #8F959E; font-size: 13px; padding: 40px; text-align: center; }
    .toast { position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: rgba(31,35,41,0.92); color: #fff; padding: 8px 16px; border-radius: 999px; font-size: 12px; display: none; z-index: 50; }
  </style>
</head>
<body>
  <header>
    <div class="row">
      <strong style="font-size:14px">${escapeHtml(project.name)}</strong>
      <span style="font-size:12px;color:#8F959E;font-family:monospace" id="cur-path">-</span>
    </div>
    <div class="seg">
      <button id="tab-pc" class="active" onclick="switchPlatform('pc')">PC 端 (${pcSvgs.length})</button>
      <button id="tab-mobile" onclick="switchPlatform('mobile')">移动端 (${mobileSvgs.length})</button>
    </div>
    <div class="row">
      <button class="btn" id="btn-back" onclick="goBack()" disabled>← 返回</button>
      <button class="btn" id="btn-hotspot" onclick="toggleHotspot()">高亮热区</button>
      <button class="btn" onclick="changeZoom(-0.15)">−</button>
      <button class="btn" id="btn-zoom" onclick="resetZoom()" style="font-family:monospace">100%</button>
      <button class="btn" onclick="changeZoom(0.15)">+</button>
      <button class="btn primary" onclick="downloadCurrentSvg()">↓ 下载 .svg</button>
    </div>
  </header>
  <div class="main">
    <aside id="sidebar"></aside>
    <div class="stage-wrap">
      <div class="stage-scale" id="stage-scale">
        <div id="stage"></div>
      </div>
    </div>
  </div>
  <div class="toast" id="toast"></div>
  <script>
    const DATA = ${jsonEscaped};
    let platform = DATA.pc.length ? 'pc' : 'mobile';
    let currentPath = null;
    let historyStack = [];
    let showHotspots = false;
    let zoom = 1;

    function toast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.style.display = 'block';
      clearTimeout(window.__tt);
      window.__tt = setTimeout(() => { el.style.display = 'none'; }, 2200);
    }

    function changeZoom(delta) {
      zoom = Math.min(2, Math.max(0.35, Number((zoom + delta).toFixed(2))));
      applyZoom();
    }

    function resetZoom() {
      zoom = 1;
      applyZoom();
    }

    function applyZoom() {
      document.getElementById('stage-scale').style.transform = 'scale(' + zoom + ')';
      document.getElementById('btn-zoom').textContent = Math.round(zoom * 100) + '%';
    }

    function normalizeHref(baseFile, href) {
      const clean = (href || '').split('#')[0].split('?')[0].trim();
      if (!clean) return null;
      if (clean.startsWith('/')) return clean.replace(/^\\/+/, '');
      const dir = baseFile.includes('/') ? baseFile.slice(0, baseFile.lastIndexOf('/')) : '';
      const parts = (dir ? dir + '/' + clean : clean).split('/');
      const stack = [];
      for (const p of parts) {
        if (!p || p === '.') continue;
        if (p === '..') stack.pop();
        else stack.push(p);
      }
      return stack.join('/');
    }

    function switchPlatform(p) {
      platform = p;
      document.getElementById('tab-pc').classList.toggle('active', p === 'pc');
      document.getElementById('tab-mobile').classList.toggle('active', p === 'mobile');
      historyStack = [];
      const list = DATA[platform];
      const entry = list.find(x => x.path === 'index.svg' || x.path === 'home.svg') || list[0];
      if (entry) openFile(entry.path, true);
      else render();
    }

    function openFile(p, push) {
      const list = DATA[platform];
      const found = list.find(x => x.path === p);
      if (!found) { toast('未找到目标页面: ' + p); return; }
      currentPath = p;
      if (push && historyStack[historyStack.length - 1] !== p) historyStack.push(p);
      render();
    }

    function goBack() {
      if (historyStack.length > 1) {
        historyStack.pop();
        currentPath = historyStack[historyStack.length - 1];
        render();
      }
    }

    function toggleHotspot() {
      showHotspots = !showHotspots;
      document.getElementById('btn-hotspot').classList.toggle('active', showHotspots);
      document.getElementById('stage').classList.toggle('hotspots', showHotspots);
    }

    function downloadCurrentSvg() {
      const item = DATA[platform].find(x => x.path === currentPath);
      if (!item) return;
      const blob = new Blob([item.content], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.path.split('/').pop() || 'screen.svg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    function render() {
      const list = DATA[platform];
      document.getElementById('btn-back').disabled = historyStack.length <= 1;
      document.getElementById('cur-path').textContent = currentPath ? platform + '/' + currentPath : '-';
      const sb = document.getElementById('sidebar');
      sb.innerHTML = list.length ? list.map(f =>
        '<button class="file-item ' + (f.path === currentPath ? 'active' : '') + '" onclick="openFile(\\'' + f.path.replace(/'/g, "\\\\'") + '\\', true)">' + f.path + '</button>'
      ).join('') : '<div class="empty">当前端暂无 SVG</div>';

      const stage = document.getElementById('stage');
      stage.className = showHotspots ? 'hotspots' : '';
      const item = list.find(x => x.path === currentPath);
      if (!item) { stage.innerHTML = '<div class="stage-pc"><div class="empty">暂无可预览的 SVG 页面</div></div>'; return; }

      const parser = new DOMParser();
      const doc = parser.parseFromString(item.content, 'image/svg+xml');
      doc.querySelectorAll('script').forEach(s => s.remove());
      const svgNode = document.importNode(doc.documentElement, true);

      stage.innerHTML = '';
      if (platform === 'mobile') {
        stage.innerHTML = '<div class="iphone-wrap"><div class="iphone-btn-l1"></div><div class="iphone-btn-l2"></div><div class="iphone-btn-l3"></div><div class="iphone-btn-r"></div><div class="iphone-frame"><div class="iphone-bezel"><div class="iphone-screen"><div class="iphone-island-wrap"><div class="iphone-island"><div class="iphone-cam"></div></div></div><div class="iphone-slot" id="svg-mount"></div><div class="iphone-home-wrap"><div class="iphone-home"></div></div></div></div></div></div>';
        document.getElementById('svg-mount').appendChild(svgNode);
      } else {
        const box = document.createElement('div');
        box.className = 'stage-pc';
        box.appendChild(svgNode);
        stage.appendChild(box);
      }

      stage.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', (e) => {
          const href = a.getAttribute('href') || a.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
          if (!href) return;
          e.preventDefault();
          const target = normalizeHref(currentPath, href);
          if (target) openFile(target, true);
        });
      });
      stage.querySelectorAll('[data-action="back"]').forEach(el => {
        el.style.cursor = 'pointer';
        el.addEventListener('click', (e) => { e.preventDefault(); goBack(); });
      });
    }

    switchPlatform(platform);
  </script>
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 导出项目为独立单文件离线 HTML 交互预览器
 */
export function exportProjectSingleHtml(projectId: string): { html: string; filename: string } {
  const project = getProjectById(projectId);
  const pcRoot = getPlatformRoot(project.id, 'pc');
  const mobileRoot = getPlatformRoot(project.id, 'mobile');

  const pcFiles = collectSvgFiles(pcRoot).map((p) => ({
    path: p,
    content: fs.readFileSync(path.join(pcRoot, ...p.split('/')), 'utf8')
  }));
  const mobileFiles = collectSvgFiles(mobileRoot).map((p) => ({
    path: p,
    content: fs.readFileSync(path.join(mobileRoot, ...p.split('/')), 'utf8')
  }));

  const html = buildOfflinePreviewHtml(project, pcFiles, mobileFiles);
  const safeSlug = project.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  return { html, filename: `${safeSlug}.html` };
}

/**
 * 将项目打包为 ZIP 流（排除 history 与 trash）
 */
export function createProjectZipArchive(
  projectId: string,
  mode: 'pure' | 'preview'
): { archive: archiver.Archiver; filename: string } {
  const project = getProjectById(projectId);
  const archive = archiver('zip', { zlib: { level: 9 } });

  const pcRoot = getPlatformRoot(project.id, 'pc');
  const mobileRoot = getPlatformRoot(project.id, 'mobile');

  if (fs.existsSync(pcRoot)) {
    archive.directory(pcRoot, 'pc');
  }
  if (fs.existsSync(mobileRoot)) {
    archive.directory(mobileRoot, 'mobile');
  }

  if (mode === 'preview') {
    const pcFiles = collectSvgFiles(pcRoot).map((p) => ({
      path: p,
      content: fs.readFileSync(path.join(pcRoot, ...p.split('/')), 'utf8')
    }));
    const mobileFiles = collectSvgFiles(mobileRoot).map((p) => ({
      path: p,
      content: fs.readFileSync(path.join(mobileRoot, ...p.split('/')), 'utf8')
    }));
    const html = buildOfflinePreviewHtml(project, pcFiles, mobileFiles);
    archive.append(html, { name: 'index.html' });
  }

  const safeSlug = project.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${safeSlug}_${mode}.zip`;
  return { archive, filename };
}
