import { DatabaseSync } from 'node:sqlite';
import { config, ensureDataDirectories } from './config.js';

let dbInstance: DatabaseSync | null = null;

/**
 * 获取或初始化全局 SQLite 数据库连接（Node 22+ 原生 node:sqlite）
 */
export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  ensureDataDirectories();

  const db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      pc_viewport TEXT NOT NULL DEFAULT '1440x900',
      mobile_viewport TEXT NOT NULL DEFAULT '390x844',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS svg_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL,
      platform TEXT NOT NULL CHECK(platform IN ('pc', 'mobile')),
      file_path TEXT NOT NULL,
      version INTEGER NOT NULL,
      snapshot_path TEXT NOT NULL,
      author TEXT NOT NULL CHECK(author IN ('ai_mcp', 'user_web')),
      commit_message TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_svg_versions_lookup
      ON svg_versions(project_id, platform, file_path, version DESC);

    CREATE TABLE IF NOT EXISTS svg_trash (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      platform TEXT NOT NULL CHECK(platform IN ('pc', 'mobile')),
      original_path TEXT NOT NULL,
      trash_file_path TEXT NOT NULL,
      deleted_by TEXT NOT NULL CHECK(deleted_by IN ('ai_mcp', 'user_web')),
      deleted_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_svg_trash_project
      ON svg_trash(project_id, deleted_at DESC);

    CREATE TABLE IF NOT EXISTS mcp_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL,
      tool_name TEXT NOT NULL,
      project_id TEXT,
      version_id INTEGER,
      arguments_json TEXT NOT NULL,
      response_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('success', 'error')),
      error_message TEXT,
      duration_ms INTEGER NOT NULL,
      source_ip TEXT NOT NULL DEFAULT '',
      auth_mode TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_mcp_logs_created
      ON mcp_logs(created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_mcp_logs_filter
      ON mcp_logs(project_id, tool_name, status);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  dbInstance = db;
  return db;
}

/**
 * 关闭数据库连接（用于测试或优雅退出）
 */
export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
