# SVG Studio — AI SVG GUI 设计平台

由 AI Agent 通过 MCP（Model Context Protocol）驱动的纯 SVG GUI 原型设计与预览管理平台。所有界面以纯物理 `.svg` 文件形式存储在服务端本地，并提供现代化双端（PC / 移动端）可视化工作台。

## 环境要求

- Node.js `v22+` LTS（使用内置 `node:sqlite`，无需额外 C++ 编译依赖）

## 快速启动

```bash
# 1. 安装前后端依赖
npm install
npm --prefix web install

# 2. 按需配置环境变量（可复制 .env.example 为 .env）
# PORT=31209
# DATA_DIR=./data
# MCP_PUBLIC_TOKEN=

# 3. 开发模式（前后端热更新，前端通过 Vite Proxy 代理至 31209）
npm run dev

# 4. 生产模式（构建前端并由 31209 单端口统一托管）
npm run build
npm start
```

> 也可直接在 VS Code 中使用 `Ctrl+Shift+P` -> `Tasks: Run Task`，运行 `.vscode/tasks.json` 中预置的开发、构建、类型检查与生产启动任务。

访问地址：`http://localhost:31209`

## MCP 接入与访问授权

- **默认开放模式**：未设置任何 Token 时，默认允许所有访问（前端、API 与 `/mcp/gui` 均免鉴权）。
- **Token 鉴权模式**：
  - 可直接在前端「接入配置 / 配置 Token」中设置访问 Token（保存在服务端数据库，**优先于**环境变量 `MCP_PUBLIC_TOKEN`）。
  - 配置 Token 后，访问前端工作台、REST API、WebSocket 及 MCP 均需校验 Token；前端输入的 Token 可自动保存在浏览器 `localStorage` 中。
  - Streamable HTTP 接入：`http://<host>:31209/mcp/gui/<token>` 或请求头携带 `Authorization: Bearer <token>`。
- **Stdio 兼容桥接**：`node scripts/mcp-stdio-bridge.mjs`（开启 Token 时可设置 `MCP_ACCESS_TOKEN` 环境变量）

## 1Panel 一键打包部署

```bash
npm run package:1panel
```

执行后将在 `release/` 目录生成 `ai-svg-gui-1panel/` 与 `ai-svg-gui-1panel.zip`（内置精简生产依赖 `package.json`、`Dockerfile`、`docker-compose.yml` 与 `DEPLOY_1PANEL.md`）。也可直接在 VS Code 运行任务 `打包为 1Panel 可部署项目`。

## 核心功能

- **多项目管理**：创建/编辑/打包导出 ZIP（支持纯净 SVG 包或自带离线 `index.html` 交互预览器）、安全二次确认删除项目。
- **双端与三视图工作台**：PC / 移动端（支持手机壳体切换）双端隔离，提供「目录树交互」、「关系拓扑图（含孤立页与断链检测）」、「独立平铺」三种视图。
- **原生 SVG 交互**：支持 `<a href="相对路径.svg">` 无刷新跳链、`data-action="back"` 返回、热区高亮与前端 `DOMPurify` 安全清洗。
- **源码分屏编辑与无损历史回滚**：集成 CodeMirror 6 XML 高亮编辑器、实时预览、历史版本 Diff 对比与一键无损回滚；支持软删除回收站一键恢复。
- **MCP 日志审计台**：实时推送并持久化所有 MCP 调用入参/出参、XML 错误拦截详情与耗时统计，默认折叠超长 `svg_content` 字段并支持跳转到对应 SVG 版本。
