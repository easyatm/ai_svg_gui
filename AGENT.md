# 工作区说明

- **项目目标**：AI Agent 驱动的 SVG GUI 原型设计与预览管理平台（默认端口 `31209`，单端口统一托管前端静态界面、REST API、WebSocket 与 MCP Streamable HTTP 服务端）。
- **核心原则与边界**：
  - 修改项目功能与结构时，必须同步更新本文件（`AGENT.md`）与 `README.md`。
  - **物理文件即真相**：SVG 原型以物理 `.svg` 文件形式保存在 `data/projects/{project_id}/{pc|mobile}/`，历史快照集中保存在 `data/history/`，数据库 `svg_versions.snapshot_path` 保存基于 `DATA_DIR/history/{project_id}/` 的相对路径（如 `pc/{hash}/v1_xxx.svg`），软删除文件保存在 `data/trash/`，元数据、系统配置与审计日志保存在 `data/db/platform.sqlite`（使用 Node 22+ 原生 `node:sqlite`）。
  - **路径安全**：所有文件路径必须经过 `pathGuard.ts` 校验（严格限定在目标项目的 `pc/` 或 `mobile/` 内，禁止 `../` 越权访问，SVG 文件强制 `.svg` 后缀）。
  - **XML 校验**：任何写入/修改 SVG（`write_svg`、`patch_svg`、`PUT /api/projects/:id/svg`）落盘前必须通过 `fast-xml-parser` 校验 XML 合法性且根节点为 `<svg>`。
  - **安全红线**：MCP 工具严禁提供删除项目功能，删除项目仅允许前端人工二次确认执行；前端渲染 SVG 必须经 `DOMPurify` 清洗（禁用 `<script>` 与 `on*` 属性，保留 `<style>`、`<a href>`、`data-action`）。
  - **访问授权模式**：未配置 Token 时默认允许所有来源访问（前端、REST API、WebSocket、`/mcp/gui`）；支持在前端配置访问 Token（存于 `app_settings` 表，优先级高于环境变量 `MCP_PUBLIC_TOKEN`），配置 Token 后前端工作台、`/api/*`（除 `/api/health`、`/api/auth/status`、`/api/auth/verify`）、`/ws` 与 MCP 端点均强制校验 Token，前端输入后可保存在 `localStorage`。

# 项目相关文件说明

- `package.json`：根工程脚本入口（`dev` 并行启动前后端，`build` 编译前端与服务端，`package:1panel` 生成 1Panel 可部署目录与 ZIP，`start` 运行 `dist/server/index.js`，`typecheck` 全量类型检查）。
- `.vscode/tasks.json`：VS Code 运行任务配置（涵盖依赖安装、开发启动、类型检查、构建、1Panel 打包与生产启动，任务名均不含冒号 `:`）。
- `tsconfig.json`：后端 NodeNext TypeScript 编译配置。
- `.env.example` / `.env`：运行时环境变量（`PORT=31209`、`DATA_DIR=./data`、`MCP_PUBLIC_TOKEN=`）。
- `scripts/mcp-stdio-bridge.mjs`：MCP stdio 到本地 Streamable HTTP (`/mcp/gui`) 的兼容桥接脚本（支持 `MCP_ACCESS_TOKEN`）。
- `scripts/package-1panel.mjs`：一键构建并打包生成 `release/ai-svg-gui-1panel/` 与 `release/ai-svg-gui-1panel.zip`（含 `Dockerfile`、`docker-compose.yml` 与 `DEPLOY_1PANEL.md`）。
- `server/config.ts`：解析环境变量与 `data/` 子目录路径。
- `server/db.ts`：初始化 `node:sqlite` 数据库连接与 `projects`、`svg_versions`、`svg_trash`、`mcp_logs`、`app_settings` 五张表。
- `server/services/authService.ts`：访问 Token 读取（前端 `app_settings` 优先于 `MCP_PUBLIC_TOKEN`）、设置/重置、请求与 WebSocket Token 提取与校验。
- `server/index.ts`：Fastify 主服务入口，挂载 REST API、MCP 路由、WebSocket (`/ws`) 与生产静态资源 (`web/dist`)。
- `server/utils/pathGuard.ts`：项目 ID、端类型与相对路径安全校验，防止目录穿越。
- `server/utils/xmlValidator.ts`：`fast-xml-parser` XML 语法与 `<svg>` 根节点强校验，返回精确行列号错误。
- `server/utils/linkParser.ts`：解析 SVG 内 `<a href>` / `xlink:href` / `data-action="back"` 与尺寸，计算跳转归一化路径与断链状态。
- `server/utils/network.ts`：来源 IP 解析（连接来源为内网/本地 IP 时读取 `X-Real-IP` 处理反向代理）及本地/私网 IPv4/IPv6 判定。
- `server/services/wsHub.ts`：WebSocket 连接管理与事件广播（`PROJECT_UPDATED`、`SVG_UPDATED`、`MCP_LOG_NEW`）。
- `server/services/projectService.ts`：项目 CRUD、统计摘要及导出功能（支持 `html` 单文件离线交互预览、`preview` 含离线 `index.html` 的 ZIP、`pure` 纯净 SVG ZIP）。
- `server/services/svgService.ts`：SVG 读写、`patch_svg` 局部替换、目录树与拓扑构建、历史版本快照与无损回滚、软删除与回收站恢复。
- `server/services/mcpLogService.ts`：MCP 调用日志持久化、多维度分页检索与清空。
- `server/mcp/registerTools.ts`：注册 10 个 MCP Tools（`list_projects`、`create_project`、`update_project_info`、`get_project_structure`、`write_svg`、`patch_svg`、`read_svg`、`rename_or_move_svg`、`delete_svg`、`get_design_guidelines`）及审计日志包装器。
- `server/routes/mcpRoute.ts`：`/mcp/gui` 与 `/mcp/gui/:token` 授权校验与 Streamable HTTP 传输路由。
- `server/routes/apiProjects.ts`：项目管理与 ZIP 导出 REST API。
- `server/routes/apiSvgs.ts`：SVG 目录拓扑、源码读写、历史版本、无损回滚与回收站 REST API。
- `server/routes/apiMcpLogs.ts`：鉴权状态/验证 (`/api/auth/*`)、系统 Token 设置 (`/api/system/token`)、MCP 调用日志与系统信息 REST API。
- `web/`：Vue 3 + Vite + TypeScript + Tailwind CSS + Pinia 前端工作台。
  - `web/vite.config.ts`：开发环境 `/api`、`/mcp`、`/ws` 代理到 `localhost:31209`。
  - `web/src/utils/router.ts`：基于浏览器 History API 的路由解析与同步（`/`、`/mcp-logs`、`/projects/:id/:platform/:viewMode`），支持刷新恢复原页面与浏览器前进/后退。
  - `web/src/components/TokenAuthGate.vue`：开启 Token 鉴权后的前端登录验证页（支持 `localStorage` 持久化保存）。
  - `web/src/stores/`：`appStore.ts`（主题/Toast/WS 状态）、`projectStore.ts`（项目/目录结构/浏览历史栈/编辑器/回收站）、`mcpLogStore.ts`（日志筛选分页与实时追加）。
  - `web/src/utils/svgSanitizer.ts`：`DOMPurify` SVG 安全清洗与端内相对路径跳链解析。
  - `web/src/views/DashboardView.vue`：项目首页、MCP 接入端点状态与最近全局动态。
  - `web/src/views/WorkspaceView.vue`：工作台主容器，整合顶部栏、目录树交互 (`TreeWorkspace.vue`)、关系拓扑图 (`TopologyWorkspace.vue`)、独立平铺 (`GalleryWorkspace.vue`)、CodeMirror 6 分屏编辑与历史 Diff 回滚 (`CodeEditorModal.vue`)、回收站抽屉 (`TrashDrawer.vue`)。
  - `web/src/components/McpLogsView.vue`：MCP 调用日志审计台（支持大字段默认折叠展开与版本跳转）。
