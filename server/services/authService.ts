import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { FastifyRequest } from 'fastify';
import { getDb } from '../db.js';
import { config } from '../config.js';

export type TokenSource = 'web' | 'env' | 'none';

const ACCESS_TOKEN_KEY = 'access_token';

/**
 * 读取当前生效的访问 Token（前端数据库配置优先于环境变量 MCP_PUBLIC_TOKEN）
 */
export function getEffectiveTokenConfig(): {
  token: string;
  source: TokenSource;
  envTokenConfigured: boolean;
  webOverrideActive: boolean;
} {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(ACCESS_TOKEN_KEY) as { value: string } | undefined;

  const envToken = config.mcpPublicToken;
  const envTokenConfigured = Boolean(envToken);

  if (row !== undefined) {
    const webToken = row.value.trim();
    return {
      token: webToken,
      source: webToken ? 'web' : 'none',
      envTokenConfigured,
      webOverrideActive: true
    };
  }

  if (envToken) {
    return {
      token: envToken,
      source: 'env',
      envTokenConfigured: true,
      webOverrideActive: false
    };
  }

  return {
    token: '',
    source: 'none',
    envTokenConfigured: false,
    webOverrideActive: false
  };
}

/**
 * 是否启用了 Token 访问控制
 */
export function isAuthEnabled(): boolean {
  return Boolean(getEffectiveTokenConfig().token);
}

/**
 * 在前端设置或清空 Token（写入 app_settings，优先级高于环境变量）
 */
export function setWebAccessToken(token: string): void {
  const db = getDb();
  const clean = (token || '').trim();
  const now = Date.now();
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(ACCESS_TOKEN_KEY, clean, now);
}

/**
 * 清除前端自定义覆盖，恢复回环境变量 MCP_PUBLIC_TOKEN（若未配置则为开放访问）
 */
export function clearWebAccessTokenOverride(): void {
  const db = getDb();
  db.prepare('DELETE FROM app_settings WHERE key = ?').run(ACCESS_TOKEN_KEY);
}

/**
 * 恒定时间校验 Token 是否匹配
 */
export function verifyAccessToken(candidate: string | undefined | null): boolean {
  const expected = getEffectiveTokenConfig().token;
  if (!expected) return true;
  if (!candidate) return false;

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(candidate.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * 从 Fastify 请求中提取携带的 Token（Header 或 Query）
 */
export function extractTokenFromFastifyRequest(req: FastifyRequest): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const xToken = req.headers['x-access-token'];
  if (typeof xToken === 'string' && xToken.trim()) {
    return xToken.trim();
  }
  const q = req.query as Record<string, unknown> | undefined;
  if (q && typeof q.token === 'string' && q.token.trim()) {
    return q.token.trim();
  }
  return '';
}

/**
 * 从原生 IncomingMessage（如 WebSocket Upgrade 请求）中提取 Token
 */
export function extractTokenFromIncomingMessage(req: IncomingMessage): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const xToken = req.headers['x-access-token'];
  if (typeof xToken === 'string' && xToken.trim()) {
    return xToken.trim();
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const qt = parsed.searchParams.get('token');
      if (qt && qt.trim()) return qt.trim();
    } catch {
      // 忽略异常 URL
    }
  }
  return '';
}

/**
 * 对 Token 做脱敏展示
 */
export function maskToken(token: string): string {
  if (!token) return '';
  if (token.length <= 6) return '••••••';
  return `${token.slice(0, 3)}••••••${token.slice(-4)}`;
}
