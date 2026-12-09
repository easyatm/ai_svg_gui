import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';

const rootDir = process.cwd();
const releaseRoot = path.join(rootDir, 'release');
const stageDir = path.join(releaseRoot, 'ai-svg-gui-1panel');
const zipPath = path.join(releaseRoot, 'ai-svg-gui-1panel.zip');

console.log('1. 执行前后端全量生产构建...');
execSync('npm run build', { cwd: rootDir, stdio: 'inherit' });

console.log('2. 整理 1Panel 可部署目录结构...');
fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });

// 复制后端编译产物与前端静态资源
fs.cpSync(path.join(rootDir, 'dist'), path.join(stageDir, 'dist'), { recursive: true });
fs.cpSync(path.join(rootDir, 'web', 'dist'), path.join(stageDir, 'web', 'dist'), { recursive: true });
fs.mkdirSync(path.join(stageDir, 'scripts'), { recursive: true });
fs.copyFileSync(
  path.join(rootDir, 'scripts', 'mcp-stdio-bridge.mjs'),
  path.join(stageDir, 'scripts', 'mcp-stdio-bridge.mjs')
);

// 生成精简生产 package.json（仅保留运行时依赖）
const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const prodPkg = {
  name: rootPkg.name || 'ai-svg-gui',
  version: rootPkg.version || '1.0.0',
  private: true,
  type: 'module',
  description: rootPkg.description,
  engines: {
    node: '>=22.0.0'
  },
  scripts: {
    start: 'node dist/server/index.js'
  },
  dependencies: rootPkg.dependencies
};
fs.writeFileSync(path.join(stageDir, 'package.json'), JSON.stringify(prodPkg, null, 2) + '\n', 'utf8');

if (fs.existsSync(path.join(rootDir, 'package-lock.json'))) {
  fs.copyFileSync(path.join(rootDir, 'package-lock.json'), path.join(stageDir, 'package-lock.json'));
}

// 写入环境配置文件模板
const envContent = 'PORT=31209\nDATA_DIR=./data\nMCP_PUBLIC_TOKEN=\n';
fs.writeFileSync(path.join(stageDir, '.env.example'), envContent, 'utf8');
fs.writeFileSync(path.join(stageDir, '.env'), envContent, 'utf8');

// 创建空 data 目录占位
fs.mkdirSync(path.join(stageDir, 'data'), { recursive: true });

// 生成 Dockerfile 与 docker-compose.yml（支持 1Panel 容器编排部署）
const dockerfile = `FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY dist ./dist
COPY web/dist ./web/dist
COPY scripts ./scripts
COPY .env.example ./.env.example
RUN mkdir -p /app/data
EXPOSE 31209
CMD ["node", "dist/server/index.js"]
`;
fs.writeFileSync(path.join(stageDir, 'Dockerfile'), dockerfile, 'utf8');

const composeYml = `services:
  ai-svg-gui:
    build: .
    container_name: ai-svg-gui
    restart: unless-stopped
    ports:
      - "31209:31209"
    env_file:
      - .env
    volumes:
      - ./data:/app/data
`;
fs.writeFileSync(path.join(stageDir, 'docker-compose.yml'), composeYml, 'utf8');

// 生成 1Panel 部署说明
const deployDoc = `# SVG Studio — 1Panel 部署指南

本压缩包为已编译完成的生产部署包，支持直接在 1Panel 上通过 **Node.js 运行环境** 或 **Docker 容器编排** 部署。

## 方式一：1Panel Node.js 网站部署（推荐）

1. 在 1Panel 确保已安装 **Node.js v22+** 运行环境（可在「运行环境 -> Node.js」创建或选择 v22）。
2. 将本压缩包上传并解压到服务器目录（例如 \`/opt/1panel/apps/ai-svg-gui\`）。
3. 进入目录安装生产依赖：
   \`\`\`bash
   npm install --omit=dev
   \`\`\`
4. 在 1Panel **「网站 -> Node.js」** 中新建项目：
   - **项目目录**：选择解压后的目录
   - **运行环境**：Node.js v22+
   - **启动命令**：\`npm start\`（或 \`node dist/server/index.js\`）
   - **运行端口**：\`31209\`
5. 如绑定域名并开启 HTTPS（OpenResty 反向代理），请确保开启 **WebSocket 支持**（默认代理配置中加入 \`Upgrade\` 与 \`Connection\` 请求头），否则前端 \`/ws\` 实时同步无法连接。

## 方式二：1Panel Docker / 容器编排部署

1. 将解压目录上传到服务器后，在 1Panel **「容器 -> 编排」** 中导入目录内的 \`docker-compose.yml\`，或直接执行：
   \`\`\`bash
   docker compose up -d --build
   \`\`\`
2. 数据持久化目录已挂载至同级 \`./data\`（含 SQLite 数据库、SVG 物理文件、历史快照与回收站）。

## 授权与 Token 说明

- 默认未设置 Token 时，允许所有来源访问工作台与 \`/mcp/gui\`。
- 可直接在前端右上角 **「接入配置 / Token」** 设置访问 Token（前端设置优先于 \`.env\` 中的 \`MCP_PUBLIC_TOKEN\`），设置后前端、API、WebSocket 与 MCP 均需校验该 Token。
`;
fs.writeFileSync(path.join(stageDir, 'DEPLOY_1PANEL.md'), deployDoc, 'utf8');

console.log('3. 生成部署压缩包 release/ai-svg-gui-1panel.zip ...');
if (fs.existsSync(zipPath)) {
  fs.rmSync(zipPath);
}

await new Promise((resolve, reject) => {
  const output = fs.createWriteStream(zipPath);
  const archive = archiver('zip', { zlib: { level: 9 } });
  output.on('close', resolve);
  archive.on('error', reject);
  archive.pipe(output);
  archive.directory(stageDir, false);
  archive.finalize();
});

const stat = fs.statSync(zipPath);
console.log(`打包完成！`);
console.log(`- 部署目录: ${stageDir}`);
console.log(`- 部署 ZIP: ${zipPath} (${(stat.size / 1024).toFixed(1)} KB)`);
