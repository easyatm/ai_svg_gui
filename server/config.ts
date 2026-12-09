import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export interface AppConfig {
  port: number;
  dataDir: string;
  dbDir: string;
  dbPath: string;
  historyDir: string;
  trashDir: string;
  projectsDir: string;
  mcpPublicToken: string;
  webDistDir: string;
}

const rawDataDir = process.env.DATA_DIR || './data';
const dataDir = path.resolve(process.cwd(), rawDataDir);

export const config: AppConfig = {
  port: Number(process.env.PORT || 31209),
  dataDir,
  dbDir: path.join(dataDir, 'db'),
  dbPath: path.join(dataDir, 'db', 'platform.sqlite'),
  historyDir: path.join(dataDir, 'history'),
  trashDir: path.join(dataDir, 'trash'),
  projectsDir: path.join(dataDir, 'projects'),
  mcpPublicToken: (process.env.MCP_PUBLIC_TOKEN || '').trim(),
  webDistDir: path.resolve(process.cwd(), 'web', 'dist')
};

/**
 * 确保系统运行所需的数据目录结构存在
 */
export function ensureDataDirectories(): void {
  const dirs = [
    config.dataDir,
    config.dbDir,
    config.historyDir,
    config.trashDir,
    config.projectsDir
  ];
  for (const dir of dirs) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
