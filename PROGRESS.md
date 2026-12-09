# AI SVG GUI 设计平台 — 实现进度追踪

> 本文档用于在每个开发步骤中详细记录已实现与未实现的功能模块，确保全流程可追溯、不遗漏。

## 总体阶段清单

- [x] **阶段 0**：阅读并拆解设计文档 (`项目设计文档.md`) 与原型稿 (`ai_svg_gui_6_svg.html`)，验证 Node.js v22 `node:sqlite` 环境。
- [x] **阶段 1**：工程骨架、依赖安装、环境配置与文档规范 (`package.json`, `tsconfig.json`, `.env.example`, `AGENT.md`, `README.md`)。
- [x] **阶段 2**：后端基础设施与核心工具 (`config.ts`, `db.ts`, `pathGuard.ts`, `xmlValidator.ts`, `linkParser.ts`, `network.ts`, `wsHub.ts`)。
- [x] **阶段 3**：后端业务服务层 (`projectService.ts`, `svgService.ts`, `mcpLogService.ts`)。
- [x] **阶段 4**：后端 REST API 路由、ZIP 离线预览包生成、MCP Streamable HTTP + 动态鉴权 + 10 个 MCP Tools (`apiProjects.ts`, `apiSvgs.ts`, `apiMcpLogs.ts`, `mcpRoute.ts`, `registerTools.ts`, `scripts/mcp-stdio-bridge.mjs`, `server/index.ts`)。
- [x] **阶段 5**：前端工程初始化与基础层 (`web/` Vite + Vue 3 + TypeScript + Tailwind CSS + Pinia + CodeMirror 6 + DOMPurify + diff)。
- [x] **阶段 6**：前端核心页面与交互实现（6 大核心界面 + 回收站抽屉 + ZIP 导出弹窗 + 暗亮双主题 + WebSocket 实时刷新）。
- [x] **阶段 7**：前后端联调、端到端功能验证（MCP 工具调用、XML 拦截、历史版本回滚、软删除恢复、拓扑解析、前端构建与单端口 `31209` 生产托管测试）。

---

## 详细功能追踪明细

### 1. 工程配置与持久化目录
- [x] `package.json` 根脚本（`dev`, `build`, `start`, `typecheck`）
- [x] `.env.example`（`PORT=31209`, `DATA_DIR=./data`, `MCP_PUBLIC_TOKEN=`）
- [x] 数据目录自动初始化：`data/db/platform.sqlite`, `data/history/`, `data/trash/`, `data/projects/`
- [x] `AGENT.md` 与 `README.md` 同步维护

### 2. 数据库 (`node:sqlite`)
- [x] `projects` 表（`id`, `name`, `description`, `pc_viewport`, `mobile_viewport`, `created_at`, `updated_at`）
- [x] `svg_versions` 表（`id`, `project_id`, `platform`, `file_path`, `version`, `snapshot_path` 为基于 `DATA_DIR/history/{project_id}/` 的相对路径, `author`, `commit_message`, `created_at`）
- [x] `svg_trash` 表（`id`, `project_id`, `platform`, `original_path`, `trash_file_path`, `deleted_by`, `deleted_at`）
- [x] `mcp_logs` 表（`id`, `request_id`, `tool_name`, `project_id`, `version_id`, `arguments_json`, `response_json`, `status`, `error_message`, `duration_ms`, `source_ip`, `auth_mode`, `created_at`）

- [x] `app_settings` 表（持久化前端设置的访问 Token，优先于环境变量 `MCP_PUBLIC_TOKEN`）

### 3. 安全与核心解析引擎
- [x] 路径穿越防护（`path.resolve` 严格限制在 `data/projects/{project_id}/{platform}/` 内，强制 `.svg` 扩展名）
- [x] XML 强制校验（`fast-xml-parser`：校验标签闭合/属性语法、根节点必须为 `<svg>`、返回精确行号与错误详情）
- [x] SVG 跳转与拓扑解析（提取 `<a href>` / `xlink:href` / `data-action="back"`，归一化相对路径与根相对路径，计算入度/出度/孤立页/断链）
- [x] 授权模式（未设置 Token 时默认允许所有访问；配置 Token 后前端、API、WS 与 MCP 均强制校验，支持前端配置优先于环境变量并保存在 `localStorage`）
- [x] 1Panel 部署打包任务（`scripts/package-1panel.mjs` 与 `.vscode/tasks.json` 任务）

### 4. MCP 接口与 10 个 Tools
- [x] Streamable HTTP 挂载在 `/mcp/gui` 与 `/mcp/gui/:token`
- [x] `scripts/mcp-stdio-bridge.mjs` stdio 兼容桥接脚本
- [x] `list_projects`
- [x] `create_project`
- [x] `update_project_info`
- [x] `get_project_structure`
- [x] `write_svg`
- [x] `patch_svg`
- [x] `read_svg`
- [x] `rename_or_move_svg`
- [x] `delete_svg`（软删除，严禁提供删除项目 Tool）
- [x] `get_design_guidelines`
- [x] 每次 MCP 调用自动写入 `mcp_logs` 并推送 WebSocket `MCP_LOG_NEW`

### 5. REST API 与 WebSocket (`31209`)
- [x] `GET /api/projects`, `POST /api/projects`, `GET /api/projects/:id`, `PUT /api/projects/:id`, `DELETE /api/projects/:id`
- [x] `GET /api/projects/:id/export?mode=pure|preview|html`（支持直接导出单文件离线 `.html` 预览器，或使用 `archiver` 打包 `pure`/`preview` ZIP）
- [x] `GET /api/projects/:id/structure?platform=pc|mobile`
- [x] `GET /api/projects/:id/svg?platform=pc&path=...`
- [x] `PUT /api/projects/:id/svg`
- [x] `GET /api/projects/:id/svg/history`, `GET /api/projects/:id/svg/history/:versionId`, `POST /api/projects/:id/svg/rollback`
- [x] `GET /api/projects/:id/trash`, `POST /api/projects/:id/trash/:trashId/restore`
- [x] `GET /api/mcp-logs`, `GET /api/mcp-logs/:id`, `DELETE /api/mcp-logs`
- [x] `GET /api/system/info`（返回端口、MCP 端点配置状态等）
- [x] WebSocket `/ws` 实时推送 `PROJECT_UPDATED`, `SVG_UPDATED`, `MCP_LOG_NEW`

### 6. 前端 Vue 3 工作台（对应 6 大核心界面）
- [x] **界面 1：项目管理首页 (`DashboardView`)** — 项目卡片、缩略图预览、新建/编辑/删除二次确认、ZIP 导出选择弹窗、MCP 接入端点状态、最近全局动态、接入配置指南弹窗
- [x] **界面 2：工作台 · 目录树与交互预览 (`TreeWorkspace`)** — 物理目录树（关联/孤立/断链徽标）、iPhone 16 Pro 实体壳体（无滚动条）/PC 画布切换、`<a href>` 平滑拦截跳转、`data-action="back"`、前进/后退/刷新/面包屑、热区高亮开关、右侧页面跳链与快照检视器
- [x] **界面 3：工作台 · 关系拓扑图 (`TopologyWorkspace`)** — 可拖拽缩放无限画布、节点缩略图预览、贝塞尔有向连线、断链标红提示、独立孤立页面分区、点击节点进入交互预览
- [x] **界面 4：工作台 · 独立平铺 (`GalleryWorkspace`)** — 网格平铺、状态/目录/关键词过滤、大中小尺寸切换、快捷预览/源码/复制/下载
- [x] **界面 5：源码分屏编辑与历史版本回滚 (`CodeEditorModal`)** — CodeMirror 6 XML 语法高亮、实时 XML 校验与分屏预览、Diff 对比模式、历史时间轴（支持单击立即预览版本图片）、无损回滚
- [x] **界面 6：MCP 调用日志审计台 (`McpLogsView`)** — 多维筛选与分页、格式化 JSON 检视、默认折叠超长 `svg_content` 字段并支持展开/复制、一键跳转对应 SVG 版本
- [x] **附加组件**：软删除回收站抽屉 (`TrashDrawer`)、DOMPurify 严格清洗（禁 `<script>`/`on*`，保留 `<style>`/`<a href>`/`data-action`）、暗亮双主题切换
