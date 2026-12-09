import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';

export type PlatformType = 'pc' | 'mobile';

const INVALID_PATH_CHAR_RE = /[<>:"|?*\x00-\x1f]/;
const SAFE_PROJECT_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

/**
 * 校验项目 ID 合法性，防止路径穿越
 */
export function assertValidProjectId(projectId: string): string {
  const trimmed = (projectId || '').trim();
  if (!SAFE_PROJECT_ID_RE.test(trimmed)) {
    throw new Error(`非法项目 ID "${projectId}"，仅允许字母、数字、下划线和短横线（1-64 位）`);
  }
  return trimmed;
}

/**
 * 校验端类型
 */
export function assertValidPlatform(platform: string): PlatformType {
  if (platform !== 'pc' && platform !== 'mobile') {
    throw new Error(`非法端类型 "${platform}"，仅支持 "pc" 或 "mobile"`);
  }
  return platform;
}

/**
 * 获取项目物理根目录
 */
export function getProjectRoot(projectId: string): string {
  const safeId = assertValidProjectId(projectId);
  return path.resolve(config.projectsDir, safeId);
}

/**
 * 获取项目指定端 (pc/mobile) 物理根目录
 */
export function getPlatformRoot(projectId: string, platform: PlatformType): string {
  const projectRoot = getProjectRoot(projectId);
  return path.resolve(projectRoot, assertValidPlatform(platform));
}

/**
 * 规范化相对路径（使用 POSIX 斜杠，去除前导/尾随斜杠并检查穿越）
 */
export function normalizeRelativePath(rawPath: string, requireSvgExt = true): string {
  if (!rawPath || typeof rawPath !== 'string') {
    throw new Error('文件路径不能为空');
  }

  let normalized = rawPath.trim().replace(/\\/g, '/');
  // 去除开头的 ./ 或 /
  normalized = normalized.replace(/^(\.\/)+/, '').replace(/^\/+/, '');
  // 去除尾部的 /
  normalized = normalized.replace(/\/+$/, '');

  if (!normalized) {
    throw new Error('路径不能指向根目录本身');
  }

  const segments = normalized.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      throw new Error(`非法路径片段 "${rawPath}"，禁止使用 "."、".." 或空目录名`);
    }
    if (INVALID_PATH_CHAR_RE.test(seg)) {
      throw new Error(`路径 "${rawPath}" 包含系统非法字符`);
    }
  }

  const joined = segments.join('/');
  if (requireSvgExt && !joined.toLowerCase().endsWith('.svg')) {
    throw new Error(`文件名 "${rawPath}" 必须以 .svg 结尾`);
  }

  return joined;
}

/**
 * 将相对路径解析为安全的物理路径，并强制校验是否严格位于 platformRoot 之内
 */
export function resolveSafeTargetPath(
  projectId: string,
  platform: PlatformType,
  rawPath: string,
  requireSvgExt = true
): { relPath: string; absPath: string; platformRoot: string } {
  const platformRoot = getPlatformRoot(projectId, platform);
  const relPath = normalizeRelativePath(rawPath, requireSvgExt);
  const absPath = path.resolve(platformRoot, ...relPath.split('/'));

  const rootWithSep = platformRoot.endsWith(path.sep) ? platformRoot : platformRoot + path.sep;
  if (!absPath.startsWith(rootWithSep)) {
    throw new Error(`路径越权访问被拦截: "${rawPath}"`);
  }

  return { relPath, absPath, platformRoot };
}

/**
 * 对文件路径生成稳定的短哈希，用于集中存放 history 快照
 */
export function hashFilePath(relPath: string): string {
  return crypto.createHash('sha256').update(relPath).digest('hex').slice(0, 16);
}
