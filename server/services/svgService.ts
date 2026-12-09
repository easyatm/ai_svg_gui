import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { config } from '../config.js';
import {
  PlatformType,
  assertValidPlatform,
  assertValidProjectId,
  getPlatformRoot,
  hashFilePath,
  resolveSafeTargetPath
} from '../utils/pathGuard.js';
import { validateSvgXml } from '../utils/xmlValidator.js';
import { parseSvgMetadata, ParsedLinkRef, SvgDimensions } from '../utils/linkParser.js';
import { getProjectById } from './projectService.js';
import { wsHub } from './wsHub.js';

export interface SvgVersionRecord {
  id: number;
  project_id: string;
  platform: PlatformType;
  file_path: string;
  version: number;
  snapshot_path: string;
  author: 'ai_mcp' | 'user_web';
  commit_message: string;
  created_at: number;
}

export interface SvgTrashRecord {
  id: string;
  project_id: string;
  platform: PlatformType;
  original_path: string;
  trash_file_path: string;
  deleted_by: 'ai_mcp' | 'user_web';
  deleted_at: number;
}

export interface StructureNode {
  path: string;
  name: string;
  folder: string;
  size: number;
  dimensions: SvgDimensions;
  version: number;
  author: string;
  updatedAt: number;
  outLinks: ParsedLinkRef[];
  inLinks: Array<{ source: string; label: string }>;
  inDegree: number;
  outDegree: number;
  isOrphan: boolean;
  brokenLinksCount: number;
  hasBackAction: boolean;
  hasScript: boolean;
  svgContent: string;
}

export interface StructureEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  kind: 'href' | 'back';
  broken: boolean;
  brokenReason?: string;
}

export interface DirectoryTreeItem {
  type: 'folder' | 'file';
  name: string;
  path: string;
  children?: DirectoryTreeItem[];
  node?: StructureNode;
}

export interface PlatformStructure {
  platform: PlatformType;
  totalCount: number;
  connectedCount: number;
  orphanCount: number;
  brokenLinksCount: number;
  nodes: StructureNode[];
  edges: StructureEdge[];
  orphanNodes: StructureNode[];
  tree: DirectoryTreeItem[];
}

export class XmlValidationError extends Error {
  line?: number;
  col?: number;
  constructor(message: string, line?: number, col?: number) {
    super(message);
    this.name = 'XmlValidationError';
    this.line = line;
    this.col = col;
  }
}

/**
 * 解析项目配置的视口尺寸字符串（如 1440x900）
 */
function parseViewportString(vp: string, fallback: { width: number; height: number }): { width: number; height: number } {
  const match = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(vp || '');
  if (!match) return fallback;
  return { width: Number(match[1]), height: Number(match[2]) };
}

/**
 * 递归列出平台目录下全部物理 .svg 文件的相对路径
 */
export function listPlatformSvgFiles(projectId: string, platform: PlatformType): string[] {
  const root = getPlatformRoot(projectId, platform);
  if (!fs.existsSync(root)) return [];
  const results: string[] = [];

  function walk(dir: string): void {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.svg')) {
        results.push(path.relative(root, full).replace(/\\/g, '/'));
      }
    }
  }

  walk(root);
  results.sort();
  return results;
}

/**
 * 根据扁平文件路径列表构建目录树结构
 */
function buildDirectoryTree(nodes: StructureNode[]): DirectoryTreeItem[] {
  const rootItems: DirectoryTreeItem[] = [];
  const folderMap = new Map<string, DirectoryTreeItem>();

  for (const node of nodes) {
    const parts = node.path.split('/');
    let currentChildren = rootItems;
    let accumPath = '';

    for (let i = 0; i < parts.length - 1; i++) {
      const folderName = parts[i];
      accumPath = accumPath ? `${accumPath}/${folderName}` : folderName;
      let folderItem = folderMap.get(accumPath);
      if (!folderItem) {
        folderItem = {
          type: 'folder',
          name: folderName,
          path: accumPath,
          children: []
        };
        folderMap.set(accumPath, folderItem);
        currentChildren.push(folderItem);
      }
      currentChildren = folderItem.children!;
    }

    currentChildren.push({
      type: 'file',
      name: node.name,
      path: node.path,
      node
    });
  }

  // 文件夹排在前面，按名称排序
  function sortTree(items: DirectoryTreeItem[]): void {
    items.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const item of items) {
      if (item.children) sortTree(item.children);
    }
  }

  sortTree(rootItems);
  return rootItems;
}

/**
 * 构建指定项目某端 (pc / mobile) 的物理目录树、拓扑边与孤立分析
 */
export function getPlatformStructure(projectId: string, platform: PlatformType): PlatformStructure {
  const project = getProjectById(projectId);
  const safePlatform = assertValidPlatform(platform);
  const root = getPlatformRoot(project.id, safePlatform);
  const files = listPlatformSvgFiles(project.id, safePlatform);
  const fileSet = new Set(files);

  const defaultVp =
    safePlatform === 'pc'
      ? parseViewportString(project.pc_viewport, { width: 1440, height: 900 })
      : parseViewportString(project.mobile_viewport, { width: 390, height: 844 });

  const db = getDb();
  const latestVersions = new Map<string, SvgVersionRecord>();
  const verRows = db
    .prepare(`
      SELECT sv.*
      FROM svg_versions sv
      INNER JOIN (
        SELECT file_path, MAX(version) AS max_ver
        FROM svg_versions
        WHERE project_id = ? AND platform = ?
        GROUP BY file_path
      ) latest
      ON sv.file_path = latest.file_path AND sv.version = latest.max_ver
      WHERE sv.project_id = ? AND sv.platform = ?
    `)
    .all(project.id, safePlatform, project.id, safePlatform) as unknown as SvgVersionRecord[];

  for (const row of verRows) {
    latestVersions.set(row.file_path, row);
  }

  const inLinksMap = new Map<string, Array<{ source: string; label: string }>>();
  for (const f of files) {
    inLinksMap.set(f, []);
  }

  const rawNodes: Array<{
    path: string;
    size: number;
    mtimeMs: number;
    svgContent: string;
    meta: ReturnType<typeof parseSvgMetadata>;
  }> = [];

  for (const rel of files) {
    const absPath = path.join(root, ...rel.split('/'));
    const stat = fs.statSync(absPath);
    const svgContent = fs.readFileSync(absPath, 'utf8');
    const meta = parseSvgMetadata(svgContent, rel, fileSet, defaultVp);
    rawNodes.push({ path: rel, size: stat.size, mtimeMs: stat.mtimeMs, svgContent, meta });

    for (const link of meta.links) {
      if (!link.broken && link.resolvedPath && inLinksMap.has(link.resolvedPath)) {
        inLinksMap.get(link.resolvedPath)!.push({ source: rel, label: link.label });
      }
    }
  }

  const edges: StructureEdge[] = [];
  const nodes: StructureNode[] = rawNodes.map((item) => {
    const ver = latestVersions.get(item.path);
    const inLinks = inLinksMap.get(item.path) || [];
    const outLinks = item.meta.links;
    const validOutDegree = outLinks.length;
    const inDegree = inLinks.length;
    const isOrphan = inDegree === 0 && validOutDegree === 0;
    const brokenLinksCount = outLinks.filter((l) => l.broken).length;

    for (const link of outLinks) {
      edges.push({
        id: `${item.path}=>${link.resolvedPath ?? link.rawHref}`,
        source: item.path,
        target: link.resolvedPath ?? link.rawHref,
        label: link.label,
        kind: 'href',
        broken: link.broken,
        brokenReason: link.brokenReason
      });
    }

    const dir = path.posix.dirname(item.path);
    return {
      path: item.path,
      name: path.posix.basename(item.path),
      folder: dir === '.' ? '' : dir,
      size: item.size,
      dimensions: item.meta.dimensions,
      version: ver?.version ?? 1,
      author: ver?.author ?? 'ai_mcp',
      updatedAt: ver?.created_at ?? Math.round(item.mtimeMs),
      outLinks,
      inLinks,
      inDegree,
      outDegree: validOutDegree,
      isOrphan,
      brokenLinksCount,
      hasBackAction: item.meta.hasBackAction,
      hasScript: item.meta.hasScript,
      svgContent: item.svgContent
    };
  });

  const orphanNodes = nodes.filter((n) => n.isOrphan);
  const brokenLinksCount = edges.filter((e) => e.broken).length;

  return {
    platform: safePlatform,
    totalCount: nodes.length,
    connectedCount: nodes.length - orphanNodes.length,
    orphanCount: orphanNodes.length,
    brokenLinksCount,
    nodes,
    edges,
    orphanNodes,
    tree: buildDirectoryTree(nodes)
  };
}

/**
 * 读取单个 SVG 源码及入链/出链元数据
 */
export function readSvgDetail(projectId: string, platform: PlatformType, rawPath: string) {
  const structure = getPlatformStructure(projectId, platform);
  const { relPath, absPath } = resolveSafeTargetPath(projectId, platform, rawPath, true);
  if (!fs.existsSync(absPath)) {
    throw new Error(`SVG 文件不存在: ${platform}/${relPath}`);
  }
  const node = structure.nodes.find((n) => n.path === relPath);
  const content = fs.readFileSync(absPath, 'utf8');
  const history = getSvgHistory(projectId, platform, relPath);

  return {
    projectId: assertValidProjectId(projectId),
    platform,
    path: relPath,
    svgContent: content,
    size: node?.size ?? Buffer.byteLength(content, 'utf8'),
    dimensions: node?.dimensions ?? { viewBox: '0 0 1440 900', width: 1440, height: 900 },
    version: node?.version ?? (history[0]?.version || 1),
    outLinks: node?.outLinks ?? [],
    inLinks: node?.inLinks ?? [],
    isOrphan: node?.isOrphan ?? true,
    hasBackAction: node?.hasBackAction ?? false,
    hasScript: node?.hasScript ?? false,
    historyCount: history.length,
    latestSnapshot: history[0] ?? null
  };
}

/**
 * 写入历史版本快照并返回新建的版本记录 ID 与版本号
 * 数据库中 snapshot_path 仅保存相对于 DATA_DIR/history/{project_id}/ 的相对路径
 */
function createVersionSnapshot(params: {
  projectId: string;
  platform: PlatformType;
  relPath: string;
  svgContent: string;
  author: 'ai_mcp' | 'user_web';
  commitMessage: string;
}): { versionId: number; version: number; snapshotPath: string } {
  const db = getDb();
  const maxRow = db
    .prepare(
      'SELECT MAX(version) AS max_ver FROM svg_versions WHERE project_id = ? AND platform = ? AND file_path = ?'
    )
    .get(params.projectId, params.platform, params.relPath) as { max_ver: number | null } | undefined;

  const nextVersion = Number(maxRow?.max_ver ?? 0) + 1;
  const now = Date.now();
  const pathHash = hashFilePath(params.relPath);
  const fileName = `v${nextVersion}_${now}.svg`;
  const relativeSnapshotPath = path.posix.join(params.platform, pathHash, fileName);

  const snapshotDir = path.join(config.historyDir, params.projectId, params.platform, pathHash);
  fs.mkdirSync(snapshotDir, { recursive: true });

  const snapshotAbsFile = path.join(snapshotDir, fileName);
  fs.writeFileSync(snapshotAbsFile, params.svgContent, 'utf8');

  const info = db
    .prepare(`
      INSERT INTO svg_versions (
        project_id, platform, file_path, version, snapshot_path, author, commit_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      params.projectId,
      params.platform,
      params.relPath,
      nextVersion,
      relativeSnapshotPath,
      params.author,
      params.commitMessage || '',
      now
    );

  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now, params.projectId);

  return {
    versionId: Number(info.lastInsertRowid),
    version: nextVersion,
    snapshotPath: relativeSnapshotPath
  };
}

/**
 * 创建或覆写单个 SVG 文件（落盘前强制 XML 校验，生成新历史版本并推送刷新）
 */
export function writeSvg(input: {
  projectId: string;
  platform: PlatformType;
  filePath: string;
  svgContent: string;
  author: 'ai_mcp' | 'user_web';
  commitMessage: string;
}) {
  const project = getProjectById(input.projectId);
  const platform = assertValidPlatform(input.platform);
  const { relPath, absPath } = resolveSafeTargetPath(project.id, platform, input.filePath, true);

  const check = validateSvgXml(input.svgContent);
  if (!check.valid) {
    throw new XmlValidationError(check.error || 'XML 校验失败', check.line, check.col);
  }

  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, input.svgContent, 'utf8');

  const snap = createVersionSnapshot({
    projectId: project.id,
    platform,
    relPath,
    svgContent: input.svgContent,
    author: input.author,
    commitMessage: input.commitMessage
  });

  const existingSet = new Set(listPlatformSvgFiles(project.id, platform));
  const meta = parseSvgMetadata(input.svgContent, relPath, existingSet);

  wsHub.broadcast('SVG_UPDATED', {
    action: 'write',
    projectId: project.id,
    platform,
    filePath: relPath,
    version: snap.version,
    versionId: snap.versionId
  });
  wsHub.broadcast('PROJECT_UPDATED', { action: 'touch', projectId: project.id });

  return {
    ok: true,
    projectId: project.id,
    platform,
    filePath: relPath,
    version: snap.version,
    versionId: snap.versionId,
    xmlValid: true,
    sanitizedScriptCount: meta.hasScript ? 1 : 0,
    detectedLinks: meta.links.map((l) => l.rawHref),
    brokenLinks: meta.links.filter((l) => l.broken).map((l) => ({ href: l.rawHref, reason: l.brokenReason }))
  };
}

/**
 * 局部查找替换修改 SVG（支持多个 patch 顺序替换，替换后强校验 XML）
 */
export function patchSvg(input: {
  projectId: string;
  platform: PlatformType;
  filePath: string;
  patches: Array<{ search: string; replace: string }>;
  author: 'ai_mcp' | 'user_web';
  commitMessage: string;
}) {
  const project = getProjectById(input.projectId);
  const platform = assertValidPlatform(input.platform);
  const { relPath, absPath } = resolveSafeTargetPath(project.id, platform, input.filePath, true);

  if (!fs.existsSync(absPath)) {
    throw new Error(`目标 SVG 文件不存在: ${platform}/${relPath}`);
  }

  if (!Array.isArray(input.patches) || input.patches.length === 0) {
    throw new Error('patches 不能为空，至少需要提供一条查找替换规则');
  }

  let content = fs.readFileSync(absPath, 'utf8');
  for (let i = 0; i < input.patches.length; i++) {
    const { search, replace } = input.patches[i];
    if (!search || typeof search !== 'string') {
      throw new Error(`第 ${i + 1} 条 patch 的 search 字段不能为空`);
    }
    const idx = content.indexOf(search);
    if (idx === -1) {
      const preview = search.length > 80 ? search.slice(0, 80) + '...' : search;
      throw new Error(`第 ${i + 1} 条 patch 未在 ${relPath} 中匹配到目标片段: "${preview}"。请先调用 read_svg 确认最新源码。`);
    }
    content = content.slice(0, idx) + replace + content.slice(idx + search.length);
  }

  const check = validateSvgXml(content);
  if (!check.valid) {
    throw new XmlValidationError(
      `Patch 应用后的 XML 校验失败，已拒绝落盘。\n${check.error || ''}`,
      check.line,
      check.col
    );
  }

  fs.writeFileSync(absPath, content, 'utf8');

  const snap = createVersionSnapshot({
    projectId: project.id,
    platform,
    relPath,
    svgContent: content,
    author: input.author,
    commitMessage: input.commitMessage
  });

  const existingSet = new Set(listPlatformSvgFiles(project.id, platform));
  const meta = parseSvgMetadata(content, relPath, existingSet);

  wsHub.broadcast('SVG_UPDATED', {
    action: 'patch',
    projectId: project.id,
    platform,
    filePath: relPath,
    version: snap.version,
    versionId: snap.versionId
  });
  wsHub.broadcast('PROJECT_UPDATED', { action: 'touch', projectId: project.id });

  return {
    ok: true,
    projectId: project.id,
    platform,
    filePath: relPath,
    appliedPatches: input.patches.length,
    version: snap.version,
    versionId: snap.versionId,
    xmlValid: true,
    detectedLinks: meta.links.map((l) => l.rawHref)
  };
}

/**
 * 重命名或移动单个 SVG 文件或子目录，并同步更新历史版本路径关联
 */
export function renameOrMoveSvg(input: {
  projectId: string;
  platform: PlatformType;
  oldPath: string;
  newPath: string;
}) {
  const project = getProjectById(input.projectId);
  const platform = assertValidPlatform(input.platform);

  const oldTarget = resolveSafeTargetPath(project.id, platform, input.oldPath, false);
  if (!fs.existsSync(oldTarget.absPath)) {
    throw new Error(`源路径不存在: ${platform}/${oldTarget.relPath}`);
  }

  const stat = fs.statSync(oldTarget.absPath);
  const isFile = stat.isFile();
  const newTarget = resolveSafeTargetPath(project.id, platform, input.newPath, isFile);

  if (oldTarget.relPath === newTarget.relPath) {
    throw new Error('源路径与目标路径相同，无需移动');
  }
  if (fs.existsSync(newTarget.absPath)) {
    throw new Error(`目标路径已存在: ${platform}/${newTarget.relPath}`);
  }

  fs.mkdirSync(path.dirname(newTarget.absPath), { recursive: true });
  fs.renameSync(oldTarget.absPath, newTarget.absPath);

  const db = getDb();
  const movedFiles: Array<{ from: string; to: string }> = [];

  if (isFile) {
    db.prepare(
      'UPDATE svg_versions SET file_path = ? WHERE project_id = ? AND platform = ? AND file_path = ?'
    ).run(newTarget.relPath, project.id, platform, oldTarget.relPath);
    movedFiles.push({ from: oldTarget.relPath, to: newTarget.relPath });
  } else {
    const prefixOld = `${oldTarget.relPath}/`;
    const rows = db
      .prepare(
        'SELECT DISTINCT file_path FROM svg_versions WHERE project_id = ? AND platform = ? AND file_path LIKE ?'
      )
      .all(project.id, platform, `${prefixOld}%`) as Array<{ file_path: string }>;
    for (const r of rows) {
      const nextRel = `${newTarget.relPath}/${r.file_path.slice(prefixOld.length)}`;
      db.prepare(
        'UPDATE svg_versions SET file_path = ? WHERE project_id = ? AND platform = ? AND file_path = ?'
      ).run(nextRel, project.id, platform, r.file_path);
      movedFiles.push({ from: r.file_path, to: nextRel });
    }
  }

  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(Date.now(), project.id);

  wsHub.broadcast('SVG_UPDATED', {
    action: 'move',
    projectId: project.id,
    platform,
    oldPath: oldTarget.relPath,
    newPath: newTarget.relPath
  });

  return {
    ok: true,
    projectId: project.id,
    platform,
    oldPath: oldTarget.relPath,
    newPath: newTarget.relPath,
    movedCount: movedFiles.length || 1
  };
}

/**
 * 软删除单个 SVG 文件或子目录，将文件移入 data/trash/ 并保留历史版本
 */
export function softDeleteSvg(input: {
  projectId: string;
  platform: PlatformType;
  filePath: string;
  deletedBy: 'ai_mcp' | 'user_web';
}) {
  const project = getProjectById(input.projectId);
  const platform = assertValidPlatform(input.platform);
  const target = resolveSafeTargetPath(project.id, platform, input.filePath, false);

  if (!fs.existsSync(target.absPath)) {
    throw new Error(`目标路径不存在: ${platform}/${target.relPath}`);
  }

  const stat = fs.statSync(target.absPath);
  const filesToDelete: Array<{ relPath: string; absPath: string }> = [];
  const platformRoot = getPlatformRoot(project.id, platform);

  if (stat.isFile()) {
    if (!target.relPath.toLowerCase().endsWith('.svg')) {
      throw new Error('仅支持删除 .svg 文件或包含 SVG 的目录');
    }
    filesToDelete.push({ relPath: target.relPath, absPath: target.absPath });
  } else if (stat.isDirectory()) {
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile() && entry.name.toLowerCase().endsWith('.svg')) {
          filesToDelete.push({
            relPath: path.relative(platformRoot, full).replace(/\\/g, '/'),
            absPath: full
          });
        }
      }
    };
    walk(target.absPath);
  }

  const db = getDb();
  const projectTrashDir = path.join(config.trashDir, project.id);
  fs.mkdirSync(projectTrashDir, { recursive: true });
  const now = Date.now();
  const trashedItems: SvgTrashRecord[] = [];

  for (const item of filesToDelete) {
    const trashId = `tr_${crypto.randomBytes(6).toString('hex')}`;
    const safeName = path.posix.basename(item.relPath).replace(/[^a-zA-Z0-9._-]/g, '_');
    const trashFilePath = path.join(projectTrashDir, `${trashId}_${safeName}`);
    fs.renameSync(item.absPath, trashFilePath);

    db.prepare(`
      INSERT INTO svg_trash (id, project_id, platform, original_path, trash_file_path, deleted_by, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(trashId, project.id, platform, item.relPath, trashFilePath, input.deletedBy, now);

    trashedItems.push({
      id: trashId,
      project_id: project.id,
      platform,
      original_path: item.relPath,
      trash_file_path: trashFilePath,
      deleted_by: input.deletedBy,
      deleted_at: now
    });
  }

  if (stat.isDirectory() && fs.existsSync(target.absPath)) {
    fs.rmSync(target.absPath, { recursive: true, force: true });
  }

  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now, project.id);

  wsHub.broadcast('SVG_UPDATED', {
    action: 'delete',
    projectId: project.id,
    platform,
    filePath: target.relPath,
    trashedCount: trashedItems.length
  });

  return {
    ok: true,
    projectId: project.id,
    platform,
    deletedPath: target.relPath,
    trashedCount: trashedItems.length,
    trashIds: trashedItems.map((t) => t.id)
  };
}

/**
 * 获取指定 SVG 文件的历史版本列表
 */
export function getSvgHistory(projectId: string, platform: PlatformType, rawPath: string): SvgVersionRecord[] {
  const safeId = assertValidProjectId(projectId);
  const safePlatform = assertValidPlatform(platform);
  const { relPath } = resolveSafeTargetPath(safeId, safePlatform, rawPath, true);
  const db = getDb();

  return db
    .prepare(`
      SELECT * FROM svg_versions
      WHERE project_id = ? AND platform = ? AND file_path = ?
      ORDER BY version DESC, id DESC
    `)
    .all(safeId, safePlatform, relPath) as unknown as SvgVersionRecord[];
}

/**
 * 将数据库中存储的 snapshot_path 解析为实际物理文件路径（基于 DATA_DIR/history/{project_id}/）
 */
function resolveSnapshotAbsPath(projectId: string, storedPath: string): string {
  const projectHistoryRoot = path.resolve(config.historyDir, projectId);
  const normalized = (storedPath || '').replace(/\\/g, '/').trim();

  // 兼容旧版绝对路径：若包含 /history/{projectId}/ 则截取其后相对片段
  const marker = `/history/${projectId}/`;
  const markerIdx = normalized.indexOf(marker);
  let relPart = normalized;
  if (markerIdx !== -1) {
    relPart = normalized.slice(markerIdx + marker.length);
  } else if (path.isAbsolute(storedPath) && fs.existsSync(storedPath)) {
    return storedPath;
  }

  const cleanRel = relPart.replace(/^\/+/, '');
  const absPath = path.resolve(projectHistoryRoot, ...cleanRel.split('/'));
  const rootWithSep = projectHistoryRoot.endsWith(path.sep) ? projectHistoryRoot : projectHistoryRoot + path.sep;
  if (!absPath.startsWith(rootWithSep)) {
    throw new Error(`非法的历史快照路径: ${storedPath}`);
  }
  return absPath;
}

/**
 * 获取指定历史版本的完整 SVG 源码
 */
export function getHistoryVersionDetail(projectId: string, versionId: number) {
  const safeId = assertValidProjectId(projectId);
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM svg_versions WHERE id = ? AND project_id = ?')
    .get(versionId, safeId) as SvgVersionRecord | undefined;

  if (!row) {
    throw new Error(`历史版本 #${versionId} 不存在`);
  }
  const absSnapshotPath = resolveSnapshotAbsPath(safeId, row.snapshot_path);
  if (!fs.existsSync(absSnapshotPath)) {
    throw new Error(`历史快照文件缺失: ${absSnapshotPath}`);
  }
  const svgContent = fs.readFileSync(absSnapshotPath, 'utf8');
  return {
    ...row,
    svgContent
  };
}

/**
 * 无损回滚到指定历史版本（生成全新版本号，不覆盖历史记录）
 */
export function rollbackSvgVersion(input: {
  projectId: string;
  platform: PlatformType;
  filePath: string;
  versionId: number;
}) {
  const detail = getHistoryVersionDetail(input.projectId, input.versionId);
  const safePlatform = assertValidPlatform(input.platform);
  const { relPath } = resolveSafeTargetPath(input.projectId, safePlatform, input.filePath, true);

  if (detail.platform !== safePlatform || detail.file_path !== relPath) {
    throw new Error('目标版本不属于当前指定的 SVG 文件');
  }

  return writeSvg({
    projectId: input.projectId,
    platform: safePlatform,
    filePath: relPath,
    svgContent: detail.svgContent,
    author: 'user_web',
    commitMessage: `无损回滚至 v${detail.version}${detail.commit_message ? ` (${detail.commit_message})` : ''}`
  });
}

/**
 * 查询项目软删除回收站列表
 */
export function listProjectTrash(projectId: string): Array<SvgTrashRecord & { size: number }> {
  const project = getProjectById(projectId);
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM svg_trash WHERE project_id = ? ORDER BY deleted_at DESC')
    .all(project.id) as unknown as SvgTrashRecord[];

  return rows.map((row) => {
    let size = 0;
    try {
      if (fs.existsSync(row.trash_file_path)) {
        size = fs.statSync(row.trash_file_path).size;
      }
    } catch {
      size = 0;
    }
    return { ...row, size };
  });
}

/**
 * 从回收站恢复单个 SVG 文件
 */
export function restoreFromTrash(projectId: string, trashId: string) {
  const project = getProjectById(projectId);
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM svg_trash WHERE id = ? AND project_id = ?')
    .get(trashId, project.id) as SvgTrashRecord | undefined;

  if (!row) {
    throw new Error(`回收站记录 "${trashId}" 不存在`);
  }
  if (!fs.existsSync(row.trash_file_path)) {
    throw new Error('回收站物理备份文件已丢失，无法恢复');
  }

  const { relPath, absPath } = resolveSafeTargetPath(project.id, row.platform, row.original_path, true);
  if (fs.existsSync(absPath)) {
    throw new Error(`恢复失败：目标路径 ${row.platform}/${relPath} 已存在同名文件`);
  }

  const content = fs.readFileSync(row.trash_file_path, 'utf8');
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.renameSync(row.trash_file_path, absPath);
  db.prepare('DELETE FROM svg_trash WHERE id = ?').run(row.id);

  // 若该文件此前没有版本记录则补建一条，或追加一条恢复记录
  const snap = createVersionSnapshot({
    projectId: project.id,
    platform: row.platform,
    relPath,
    svgContent: content,
    author: 'user_web',
    commitMessage: `从回收站恢复 (${row.original_path})`
  });

  wsHub.broadcast('SVG_UPDATED', {
    action: 'restore',
    projectId: project.id,
    platform: row.platform,
    filePath: relPath,
    version: snap.version,
    versionId: snap.versionId
  });

  return {
    ok: true,
    projectId: project.id,
    platform: row.platform,
    filePath: relPath,
    version: snap.version
  };
}
