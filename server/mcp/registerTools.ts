import crypto from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  createProject,
  listProjects,
  updateProjectInfo
} from '../services/projectService.js';
import {
  getPlatformStructure,
  patchSvg,
  readSvgDetail,
  renameOrMoveSvg,
  softDeleteSvg,
  writeSvg
} from '../services/svgService.js';
import { recordMcpLog } from '../services/mcpLogService.js';

export interface McpRequestContext {
  sourceIp: string;
  authMode: 'open' | 'token';
}

const DESIGN_GUIDELINES = `# SVG Studio — AI SVG 编写规范与交互协议

## 1. 核心原则
- **100% 纯原生自包含 SVG**：所有样式使用内联属性或内置 \`<style>\` 标签，图标全部采用纯 SVG 路径绘制（\`<path>\`, \`<rect>\`, \`<circle>\` 等），禁止引用外部图片 URL、外部 CSS 或外部字体。
- **严禁脚本与危险事件**：禁止编写 \`<script>\` 标签和 \`on*\` 内联事件属性（如 \`onclick\`, \`onload\`），前端 DOMPurify 会拦截并剥离。
- **双端隔离**：每个项目固定分为 \`pc\` 和 \`mobile\` 两个独立根目录。
  - PC 端建议视口：\`viewBox="0 0 1440 900"\`
  - 移动端建议视口：\`viewBox="0 0 390 844"\`（或项目配置的视口尺寸）
- **文件命名**：所有文件必须以 \`.svg\` 结尾，可使用子目录组织模块（例如 \`auth/login.svg\`、\`main/home.svg\`）。

## 2. 页面跳转与交互规范
1. **标准页面跳转（原生 \`<a href>\`）**：
   使用标准 \`<a href="相对路径.svg">\` 包裹可点击区域，支持相对路径（\`./detail.svg\`、\`../auth/login.svg\`）或当前端根路径（\`/dashboard/overview.svg\`）。
   \`\`\`xml
   <a href="./room-detail.svg">
     <g cursor="pointer">
       <rect x="24" y="308" width="160" height="118" rx="14" fill="#FFFFFF" stroke="#E5E7EB"/>
       <text x="40" y="370" font-size="14" fill="#1F2329">进入房间详情</text>
     </g>
   </a>
   \`\`\`
2. **返回上一页（\`data-action="back"\`）**：
   \`\`\`xml
   <g data-action="back" cursor="pointer">
     <text x="20" y="32" fill="#646A73">← 返回</text>
   </g>
   \`\`\`

## 3. 增量修改与自修复
- 创建整页时调用 \`write_svg\`；局部修改优先使用 \`patch_svg\` 节省 Token。
- 落盘前系统会用 \`fast-xml-parser\` 校验 XML 合法性与 \`<svg>\` 根节点；若返回行号错误，请修复 XML 后重试。
- 删除页面时 \`delete_svg\` 仅做软删除移入回收站；本平台不提供通过 MCP 删除项目的能力。
`;

/**
 * 包装 MCP Tool 执行过程：统一捕获异常、统计耗时并记录至 mcp_logs
 */
async function executeWithAudit(
  toolName: string,
  args: Record<string, unknown>,
  extra: { requestId?: unknown },
  ctx: McpRequestContext,
  handler: () => Promise<{
    result: unknown;
    projectId?: string | null;
    versionId?: number | null;
  }>
) {
  const start = Date.now();
  const requestId = extra?.requestId !== undefined ? String(extra.requestId) : `req_${crypto.randomBytes(6).toString('hex')}`;
  const fallbackProjectId = typeof args.project_id === 'string' ? args.project_id : null;

  try {
    const { result, projectId, versionId } = await handler();
    const durationMs = Date.now() - start;
    const responseJson = JSON.stringify(result);

    recordMcpLog({
      request_id: requestId,
      tool_name: toolName,
      project_id: projectId ?? fallbackProjectId,
      version_id: versionId ?? null,
      arguments_json: JSON.stringify(args),
      response_json: responseJson,
      status: 'success',
      error_message: null,
      duration_ms: durationMs,
      source_ip: ctx.sourceIp,
      auth_mode: ctx.authMode
    });

    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }]
    };
  } catch (err) {
    const durationMs = Date.now() - start;
    const errorMessage = err instanceof Error ? err.message : String(err);
    const errorPayload = { ok: false, error: errorMessage };

    recordMcpLog({
      request_id: requestId,
      tool_name: toolName,
      project_id: fallbackProjectId,
      version_id: null,
      arguments_json: JSON.stringify(args),
      response_json: JSON.stringify(errorPayload),
      status: 'error',
      error_message: errorMessage,
      duration_ms: durationMs,
      source_ip: ctx.sourceIp,
      auth_mode: ctx.authMode
    });

    return {
      isError: true,
      content: [{ type: 'text' as const, text: errorMessage }]
    };
  }
}

/**
 * 为 McpServer 注册全部 10 个 GUI 设计平台工具（严禁包含删除项目工具）
 */
export function registerGuiMcpTools(server: McpServer, ctxProvider: () => McpRequestContext): void {
  // 1. list_projects
  server.registerTool(
    'list_projects',
    {
      description: '获取所有 GUI 设计项目列表及 PC/Mobile 页面统计信息',
      inputSchema: {}
    },
    async (_args, extra) =>
      executeWithAudit('list_projects', {}, extra, ctxProvider(), async () => {
        const projects = listProjects().map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          pc_viewport: p.pc_viewport,
          mobile_viewport: p.mobile_viewport,
          pc_count: p.pc_count,
          mobile_count: p.mobile_count,
          orphan_count: p.orphan_count,
          latest_version: p.latest_version,
          updated_at: p.updated_at
        }));
        return { result: { ok: true, count: projects.length, projects } };
      })
  );

  // 2. create_project
  server.registerTool(
    'create_project',
    {
      description: '创建一个新的 GUI 设计项目，自动初始化 pc/ 和 mobile/ 目录',
      inputSchema: {
        name: z.string().min(1).describe('项目名称'),
        description: z.string().optional().describe('项目描述或设计背景'),
        pc_viewport: z.string().optional().describe('PC 默认视口尺寸，如 1440x900'),
        mobile_viewport: z.string().optional().describe('移动端默认视口尺寸，如 390x844'),
        id: z.string().optional().describe('可选自定义项目 slug ID（仅字母数字与 - _）')
      }
    },
    async (args, extra) =>
      executeWithAudit('create_project', args, extra, ctxProvider(), async () => {
        const project = createProject(args);
        return {
          projectId: project.id,
          result: {
            ok: true,
            project: {
              id: project.id,
              name: project.name,
              description: project.description,
              pc_viewport: project.pc_viewport,
              mobile_viewport: project.mobile_viewport
            }
          }
        };
      })
  );

  // 3. update_project_info
  server.registerTool(
    'update_project_info',
    {
      description: '更新指定项目的名称、描述或默认视口尺寸',
      inputSchema: {
        project_id: z.string().min(1).describe('项目 ID'),
        name: z.string().optional().describe('新的项目名称'),
        description: z.string().optional().describe('新的项目描述'),
        pc_viewport: z.string().optional().describe('新的 PC 视口尺寸'),
        mobile_viewport: z.string().optional().describe('新的移动端视口尺寸')
      }
    },
    async (args, extra) =>
      executeWithAudit('update_project_info', args, extra, ctxProvider(), async () => {
        const updated = updateProjectInfo(args.project_id, args);
        return {
          projectId: updated.id,
          result: {
            ok: true,
            project: {
              id: updated.id,
              name: updated.name,
              description: updated.description,
              pc_viewport: updated.pc_viewport,
              mobile_viewport: updated.mobile_viewport
            }
          }
        };
      })
  );

  // 4. get_project_structure
  server.registerTool(
    'get_project_structure',
    {
      description: '获取指定项目下 PC/Mobile 的物理目录树、页面跳转拓扑、孤立页与断链详情',
      inputSchema: {
        project_id: z.string().min(1).describe('项目 ID'),
        platform: z.enum(['pc', 'mobile', 'all']).optional().default('all').describe('查询端范围：pc | mobile | all')
      }
    },
    async (args, extra) =>
      executeWithAudit('get_project_structure', args, extra, ctxProvider(), async () => {
        const target = args.platform ?? 'all';
        const simplify = (s: ReturnType<typeof getPlatformStructure>) => ({
          platform: s.platform,
          totalCount: s.totalCount,
          connectedCount: s.connectedCount,
          orphanCount: s.orphanCount,
          brokenLinksCount: s.brokenLinksCount,
          files: s.nodes.map((n) => ({
            path: n.path,
            version: n.version,
            dimensions: n.dimensions,
            isOrphan: n.isOrphan,
            inLinks: n.inLinks,
            outLinks: n.outLinks
          })),
          edges: s.edges,
          orphanFiles: s.orphanNodes.map((n) => n.path)
        });

        const data: Record<string, unknown> = { ok: true, project_id: args.project_id };
        if (target === 'pc' || target === 'all') {
          data.pc = simplify(getPlatformStructure(args.project_id, 'pc'));
        }
        if (target === 'mobile' || target === 'all') {
          data.mobile = simplify(getPlatformStructure(args.project_id, 'mobile'));
        }
        return { projectId: args.project_id, result: data };
      })
  );

  // 5. write_svg
  server.registerTool(
    'write_svg',
    {
      description: '创建或整文件覆写单个 SVG 文件（落盘前强制 XML 校验，自动建目录、存历史版本并推送前端刷新）',
      inputSchema: {
        project_id: z.string().min(1).describe('项目 ID'),
        platform: z.enum(['pc', 'mobile']).describe('端类型：pc 或 mobile'),
        file_path: z.string().min(1).describe('端内相对路径，必须以 .svg 结尾，如 auth/login.svg'),
        svg_content: z.string().min(1).describe('完整合法的纯 SVG XML 源码，根节点必须为 <svg>'),
        commit_message: z.string().optional().default('AI 写入 SVG').describe('版本变更说明')
      }
    },
    async (args, extra) =>
      executeWithAudit('write_svg', args, extra, ctxProvider(), async () => {
        const res = writeSvg({
          projectId: args.project_id,
          platform: args.platform,
          filePath: args.file_path,
          svgContent: args.svg_content,
          author: 'ai_mcp',
          commitMessage: args.commit_message || 'AI 写入 SVG'
        });
        return { projectId: res.projectId, versionId: res.versionId, result: res };
      })
  );

  // 6. patch_svg
  server.registerTool(
    'patch_svg',
    {
      description: '对已有 SVG 进行局部查找替换（节省 Token，替换后同样强制校验 XML 并生成新版本）',
      inputSchema: {
        project_id: z.string().min(1).describe('项目 ID'),
        platform: z.enum(['pc', 'mobile']).describe('端类型：pc 或 mobile'),
        file_path: z.string().min(1).describe('端内相对路径，如 main/home.svg'),
        patches: z
          .array(
            z.object({
              search: z.string().min(1).describe('需要精确匹配的现有源码片段'),
              replace: z.string().describe('替换后的源码片段')
            })
          )
          .min(1)
          .describe('顺序执行的查找替换列表'),
        commit_message: z.string().optional().default('AI 局部修改 SVG').describe('版本变更说明')
      }
    },
    async (args, extra) =>
      executeWithAudit('patch_svg', args, extra, ctxProvider(), async () => {
        const res = patchSvg({
          projectId: args.project_id,
          platform: args.platform,
          filePath: args.file_path,
          patches: args.patches,
          author: 'ai_mcp',
          commitMessage: args.commit_message || 'AI 局部修改 SVG'
        });
        return { projectId: res.projectId, versionId: res.versionId, result: res };
      })
  );

  // 7. read_svg
  server.registerTool(
    'read_svg',
    {
      description: '读取指定 SVG 文件的当前源码与关联链接信息，供迭代修改时参考',
      inputSchema: {
        project_id: z.string().min(1).describe('项目 ID'),
        platform: z.enum(['pc', 'mobile']).describe('端类型：pc 或 mobile'),
        file_path: z.string().min(1).describe('端内相对路径，如 main/home.svg')
      }
    },
    async (args, extra) =>
      executeWithAudit('read_svg', args, extra, ctxProvider(), async () => {
        const detail = readSvgDetail(args.project_id, args.platform, args.file_path);
        return {
          projectId: detail.projectId,
          result: {
            ok: true,
            project_id: detail.projectId,
            platform: detail.platform,
            file_path: detail.path,
            version: detail.version,
            dimensions: detail.dimensions,
            outLinks: detail.outLinks,
            inLinks: detail.inLinks,
            svg_content: detail.svgContent
          }
        };
      })
  );

  // 8. rename_or_move_svg
  server.registerTool(
    'rename_or_move_svg',
    {
      description: '重命名或移动单个 SVG 文件或子目录路径，并自动同步历史版本关联路径',
      inputSchema: {
        project_id: z.string().min(1).describe('项目 ID'),
        platform: z.enum(['pc', 'mobile']).describe('端类型：pc 或 mobile'),
        old_path: z.string().min(1).describe('原相对路径'),
        new_path: z.string().min(1).describe('新相对路径')
      }
    },
    async (args, extra) =>
      executeWithAudit('rename_or_move_svg', args, extra, ctxProvider(), async () => {
        const res = renameOrMoveSvg({
          projectId: args.project_id,
          platform: args.platform,
          oldPath: args.old_path,
          newPath: args.new_path
        });
        return { projectId: res.projectId, result: res };
      })
  );

  // 9. delete_svg
  server.registerTool(
    'delete_svg',
    {
      description: '软删除单个 SVG 文件或子目录（移入全局回收站并保留历史版本，可在前端随时恢复）',
      inputSchema: {
        project_id: z.string().min(1).describe('项目 ID'),
        platform: z.enum(['pc', 'mobile']).describe('端类型：pc 或 mobile'),
        file_path: z.string().min(1).describe('要软删除的 SVG 文件或子目录相对路径')
      }
    },
    async (args, extra) =>
      executeWithAudit('delete_svg', args, extra, ctxProvider(), async () => {
        const res = softDeleteSvg({
          projectId: args.project_id,
          platform: args.platform,
          filePath: args.file_path,
          deletedBy: 'ai_mcp'
        });
        return { projectId: res.projectId, result: res };
      })
  );

  // 10. get_design_guidelines
  server.registerTool(
    'get_design_guidelines',
    {
      description: '获取本平台的 SVG 编写规范、跳转协议 (<a href> / data-action="back") 与安全约束',
      inputSchema: {}
    },
    async (_args, extra) =>
      executeWithAudit('get_design_guidelines', {}, extra, ctxProvider(), async () => {
        return {
          result: {
            ok: true,
            guidelines: DESIGN_GUIDELINES
          }
        };
      })
  );
}
