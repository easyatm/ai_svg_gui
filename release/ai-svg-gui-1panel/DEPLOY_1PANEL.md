# SVG Studio — 1Panel 部署指南

本压缩包为已编译完成的生产部署包，支持直接在 1Panel 上通过 **Node.js 运行环境** 或 **Docker 容器编排** 部署。

## 方式一：1Panel Node.js 网站部署（推荐）

1. 在 1Panel 确保已安装 **Node.js v22+** 运行环境（可在「运行环境 -> Node.js」创建或选择 v22）。
2. 将本压缩包上传并解压到服务器目录（例如 `/opt/1panel/apps/ai-svg-gui`）。
3. 进入目录安装生产依赖：
   ```bash
   npm install --omit=dev
   ```
4. 在 1Panel **「网站 -> Node.js」** 中新建项目：
   - **项目目录**：选择解压后的目录
   - **运行环境**：Node.js v22+
   - **启动命令**：`npm start`（或 `node dist/server/index.js`）
   - **运行端口**：`31209`
5. 如绑定域名并开启 HTTPS（OpenResty 反向代理），请确保开启 **WebSocket 支持**（默认代理配置中加入 `Upgrade` 与 `Connection` 请求头），否则前端 `/ws` 实时同步无法连接。

## 方式二：1Panel Docker / 容器编排部署

1. 将解压目录上传到服务器后，在 1Panel **「容器 -> 编排」** 中导入目录内的 `docker-compose.yml`，或直接执行：
   ```bash
   docker compose up -d --build
   ```
2. 数据持久化目录已挂载至同级 `./data`（含 SQLite 数据库、SVG 物理文件、历史快照与回收站）。

## 授权与 Token 说明

- 默认未设置 Token 时，允许所有来源访问工作台与 `/mcp/gui`。
- 可直接在前端右上角 **「接入配置 / Token」** 设置访问 Token（前端设置优先于 `.env` 中的 `MCP_PUBLIC_TOKEN`），设置后前端、API、WebSocket 与 MCP 均需校验该 Token。
