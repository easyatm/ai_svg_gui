import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { resolveClientIp } from '../utils/network.js';
import {
  extractTokenFromFastifyRequest,
  getEffectiveTokenConfig,
  verifyAccessToken
} from '../services/authService.js';
import { McpRequestContext, registerGuiMcpTools } from '../mcp/registerTools.js';

interface ActiveSession {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
  context: McpRequestContext;
}

const sessions = new Map<string, ActiveSession>();

/**
 * 校验 MCP 接入权限：
 * - 未配置 Token 时，默认允许所有访问（免鉴权）
 * - 配置了 Token 时（前端配置优先于环境变量）：
 *   - 必须通过 /mcp/gui/{token} 路径或 Header (Authorization Bearer / X-Access-Token) / ?token= 校验通过
 */
function authenticateMcpRequest(
  req: FastifyRequest,
  reply: FastifyReply,
  tokenParam?: string
): McpRequestContext | null {
  const clientIp = resolveClientIp(req.raw.socket?.remoteAddress || req.ip, req.headers);
  const { token: effectiveToken } = getEffectiveTokenConfig();

  // 未设置 Token：默认允许所有访问
  if (!effectiveToken) {
    return { sourceIp: clientIp, authMode: 'open' };
  }

  const candidate = tokenParam !== undefined ? tokenParam : extractTokenFromFastifyRequest(req);
  if (!candidate) {
    reply.code(401).send({
      error: '服务端已配置访问 Token，请通过 /mcp/gui/{token} 或携带 Authorization Bearer Token 访问'
    });
    return null;
  }

  if (!verifyAccessToken(candidate)) {
    reply.code(401).send({
      error: '无效的 MCP 访问 Token'
    });
    return null;
  }

  return { sourceIp: clientIp, authMode: 'token' };
}

/**
 * 统一处理 MCP Streamable HTTP 请求（支持有状态会话与无状态单次请求）
 */
async function handleMcpHttp(
  req: FastifyRequest,
  reply: FastifyReply,
  ctx: McpRequestContext
): Promise<void> {
  const sessionIdHeader = req.headers['mcp-session-id'];
  const sessionId = Array.isArray(sessionIdHeader) ? sessionIdHeader[0] : sessionIdHeader;

  if (sessionId) {
    const existing = sessions.get(sessionId);
    if (!existing) {
      reply.code(404).send({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Session not found' },
        id: null
      });
      return;
    }
    existing.context = ctx;
    reply.hijack();
    await existing.transport.handleRequest(req.raw, reply.raw, req.body);
    return;
  }

  if (req.method === 'POST' && isInitializeRequest(req.body)) {
    let currentCtx = ctx;
    const server = new McpServer(
      { name: 'ai-svg-gui-platform', version: '1.0.0' },
      { capabilities: { tools: {} } }
    );
    registerGuiMcpTools(server, () => currentCtx);

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: (newSessionId) => {
        sessions.set(newSessionId, {
          server,
          transport,
          get context() {
            return currentCtx;
          },
          set context(val: McpRequestContext) {
            currentCtx = val;
          }
        });
      }
    });

    transport.onclose = () => {
      if (transport.sessionId) {
        sessions.delete(transport.sessionId);
      }
    };

    await server.connect(transport);
    reply.hijack();
    await transport.handleRequest(req.raw, reply.raw, req.body);
    return;
  }

  if (req.method === 'POST') {
    const server = new McpServer(
      { name: 'ai-svg-gui-platform', version: '1.0.0' },
      { capabilities: { tools: {} } }
    );
    registerGuiMcpTools(server, () => ctx);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined
    });
    reply.raw.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    await server.connect(transport);
    reply.hijack();
    await transport.handleRequest(req.raw, reply.raw, req.body);
    return;
  }

  reply.code(400).send({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Bad Request: 缺少 mcp-session-id 或有效的 initialize 请求' },
    id: null
  });
}

/**
 * 注册 /mcp/gui 与 /mcp/gui/:token 路由
 */
export async function registerMcpRoutes(app: FastifyInstance): Promise<void> {
  app.all('/mcp/gui', async (req, reply) => {
    const ctx = authenticateMcpRequest(req, reply);
    if (!ctx) return;
    await handleMcpHttp(req, reply, ctx);
  });

  app.all<{ Params: { token: string } }>('/mcp/gui/:token', async (req, reply) => {
    const ctx = authenticateMcpRequest(req, reply, req.params.token);
    if (!ctx) return;
    await handleMcpHttp(req, reply, ctx);
  });
}
