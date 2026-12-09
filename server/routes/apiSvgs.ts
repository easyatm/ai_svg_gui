import type { FastifyInstance } from 'fastify';
import { assertValidPlatform, PlatformType } from '../utils/pathGuard.js';
import {
  XmlValidationError,
  getHistoryVersionDetail,
  getPlatformStructure,
  getSvgHistory,
  listProjectTrash,
  readSvgDetail,
  restoreFromTrash,
  rollbackSvgVersion,
  softDeleteSvg,
  writeSvg
} from '../services/svgService.js';

export async function registerSvgRoutes(app: FastifyInstance): Promise<void> {
  app.get<{
    Params: { id: string };
    Querystring: { platform?: string };
  }>('/api/projects/:id/structure', async (req, reply) => {
    try {
      const platform = assertValidPlatform(req.query.platform || 'pc');
      const structure = getPlatformStructure(req.params.id, platform);
      return { ok: true, structure };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  app.get<{
    Params: { id: string };
    Querystring: { platform?: string; path?: string };
  }>('/api/projects/:id/svg', async (req, reply) => {
    try {
      const platform = assertValidPlatform(req.query.platform || 'pc');
      const filePath = req.query.path || '';
      const detail = readSvgDetail(req.params.id, platform, filePath);
      return { ok: true, detail };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  app.put<{
    Params: { id: string };
    Body: {
      platform: PlatformType;
      path: string;
      svgContent: string;
      commitMessage?: string;
    };
  }>('/api/projects/:id/svg', async (req, reply) => {
    try {
      const body = req.body || ({} as { platform: PlatformType; path: string; svgContent: string });
      const res = writeSvg({
        projectId: req.params.id,
        platform: body.platform,
        filePath: body.path,
        svgContent: body.svgContent,
        author: 'user_web',
        commitMessage: body.commitMessage || '前端源码编辑器保存'
      });
      return res;
    } catch (err) {
      if (err instanceof XmlValidationError) {
        return reply.code(422).send({
          ok: false,
          error: err.message,
          line: err.line,
          col: err.col
        });
      }
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  app.delete<{
    Params: { id: string };
    Querystring: { platform?: string; path?: string };
  }>('/api/projects/:id/svg', async (req, reply) => {
    try {
      const platform = assertValidPlatform(req.query.platform || 'pc');
      const filePath = req.query.path || '';
      const res = softDeleteSvg({
        projectId: req.params.id,
        platform,
        filePath,
        deletedBy: 'user_web'
      });
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  app.get<{
    Params: { id: string };
    Querystring: { platform?: string; path?: string };
  }>('/api/projects/:id/svg/history', async (req, reply) => {
    try {
      const platform = assertValidPlatform(req.query.platform || 'pc');
      const filePath = req.query.path || '';
      const versions = getSvgHistory(req.params.id, platform, filePath);
      return { ok: true, versions };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  });

  app.get<{
    Params: { id: string; versionId: string };
  }>('/api/projects/:id/svg/history/:versionId', async (req, reply) => {
    try {
      const versionId = Number(req.params.versionId);
      if (Number.isNaN(versionId)) {
        return reply.code(400).send({ ok: false, error: '无效的版本 ID' });
      }
      const version = getHistoryVersionDetail(req.params.id, versionId);
      return { ok: true, version };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  app.post<{
    Params: { id: string };
    Body: {
      platform: PlatformType;
      path: string;
      versionId: number;
    };
  }>('/api/projects/:id/svg/rollback', async (req, reply) => {
    try {
      const body = req.body || ({} as { platform: PlatformType; path: string; versionId: number });
      const res = rollbackSvgVersion({
        projectId: req.params.id,
        platform: body.platform,
        filePath: body.path,
        versionId: Number(body.versionId)
      });
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id/trash', async (req, reply) => {
    try {
      const items = listProjectTrash(req.params.id);
      return { ok: true, items };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  app.post<{ Params: { id: string; trashId: string } }>(
    '/api/projects/:id/trash/:trashId/restore',
    async (req, reply) => {
      try {
        const res = restoreFromTrash(req.params.id, req.params.trashId);
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
      }
    }
  );
}
