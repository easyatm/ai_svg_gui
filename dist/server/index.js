import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { WebSocketServer } from 'ws';
import { config, ensureDataDirectories } from './config.js';
import { closeDb, getDb } from './db.js';
import { wsHub } from './services/wsHub.js';
import { extractTokenFromFastifyRequest, extractTokenFromIncomingMessage, isAuthEnabled, verifyAccessToken } from './services/authService.js';
import { registerProjectRoutes } from './routes/apiProjects.js';
import { registerSvgRoutes } from './routes/apiSvgs.js';
import { registerMcpLogRoutes } from './routes/apiMcpLogs.js';
import { registerMcpRoutes } from './routes/mcpRoute.js';
const AUTH_EXEMPT_API_PATHS = new Set(['/api/health', '/api/auth/status', '/api/auth/verify']);
export async function createAppServer() {
    ensureDataDirectories();
    getDb();
    const app = Fastify({
        logger: {
            level: process.env.LOG_LEVEL || 'info'
        },
        bodyLimit: 16 * 1024 * 1024 // 允许较大的 SVG 内容写入
    });
    await app.register(cors, {
        origin: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
    });
    // 全局 REST API 访问 Token 鉴权（仅在配置了 Token 时生效；未配置时默认允许所有访问）
    app.addHook('onRequest', async (req, reply) => {
        const rawPath = (req.url || '').split('?')[0];
        if (!rawPath.startsWith('/api/'))
            return;
        if (AUTH_EXEMPT_API_PATHS.has(rawPath))
            return;
        if (!isAuthEnabled())
            return;
        const token = extractTokenFromFastifyRequest(req);
        if (!verifyAccessToken(token)) {
            return reply.code(401).send({
                ok: false,
                authRequired: true,
                error: '访问未授权：请输入有效的访问 Token'
            });
        }
    });
    // 健康检查
    app.get('/api/health', async () => ({
        ok: true,
        port: config.port,
        authEnabled: isAuthEnabled(),
        wsClients: wsHub.getClientCount()
    }));
    // 注册 REST API 与 MCP Streamable HTTP 路由
    await registerProjectRoutes(app);
    await registerSvgRoutes(app);
    await registerMcpLogRoutes(app);
    await registerMcpRoutes(app);
    // 生产环境托管前端静态构建产物 (web/dist)
    if (fs.existsSync(config.webDistDir)) {
        await app.register(fastifyStatic, {
            root: config.webDistDir,
            prefix: '/'
        });
        app.setNotFoundHandler((req, reply) => {
            if (req.url.startsWith('/api/') || req.url.startsWith('/mcp/')) {
                return reply.code(404).send({ ok: false, error: `接口不存在: ${req.method} ${req.url}` });
            }
            const indexPath = path.join(config.webDistDir, 'index.html');
            if (fs.existsSync(indexPath)) {
                return reply.type('text/html; charset=utf-8').send(fs.readFileSync(indexPath, 'utf8'));
            }
            return reply.code(404).send({ ok: false, error: '未找到前端构建产物' });
        });
    }
    // 在底层 HTTP Server 挂载 /ws 实时推送端点（配置 Token 时同样校验）
    const wss = new WebSocketServer({ noServer: true });
    wss.on('connection', (ws) => {
        wsHub.addClient(ws);
    });
    app.server.on('upgrade', (request, socket, head) => {
        const reqUrl = request.url || '';
        if (reqUrl === '/ws' || reqUrl.startsWith('/ws?')) {
            if (isAuthEnabled()) {
                const token = extractTokenFromIncomingMessage(request);
                if (!verifyAccessToken(token)) {
                    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
                    socket.destroy();
                    return;
                }
            }
            wss.handleUpgrade(request, socket, head, (ws) => {
                wss.emit('connection', ws, request);
            });
        }
        else {
            socket.destroy();
        }
    });
    return app;
}
async function main() {
    const app = await createAppServer();
    try {
        await app.listen({ port: config.port, host: '0.0.0.0' });
        app.log.info(`SVG Studio 服务已启动: http://localhost:${config.port}`);
        app.log.info(`MCP Streamable HTTP: http://localhost:${config.port}/mcp/gui`);
    }
    catch (err) {
        app.log.error(err);
        process.exit(1);
    }
    const shutdown = async () => {
        await app.close();
        closeDb();
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}
// 仅作为主模块执行时自动启动监听
const isEntry = process.argv[1] && path.resolve(process.argv[1]).endsWith(`index${path.extname(process.argv[1])}`);
if (isEntry) {
    main();
}
