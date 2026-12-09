import type { FastifyInstance } from 'fastify';
import {
  createProject,
  createProjectZipArchive,
  deleteProject,
  exportProjectSingleHtml,
  getProjectById,
  listProjects,
  updateProjectInfo
} from '../services/projectService.js';

export async function registerProjectRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/projects', async () => {
    return { ok: true, projects: listProjects() };
  });

  app.post<{
    Body: {
      id?: string;
      name: string;
      description?: string;
      pc_viewport?: string;
      mobile_viewport?: string;
    };
  }>('/api/projects', async (req, reply) => {
    try {
      const project = createProject(req.body || { name: '' });
      return reply.code(201).send({ ok: true, project });
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    try {
      const project = getProjectById(req.params.id);
      return { ok: true, project };
    } catch (err) {
      return reply.code(404).send({
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  });

  app.put<{
    Params: { id: string };
    Body: {
      name?: string;
      description?: string;
      pc_viewport?: string;
      mobile_viewport?: string;
    };
  }>('/api/projects/:id', async (req, reply) => {
    try {
      const project = updateProjectInfo(req.params.id, req.body || {});
      return { ok: true, project };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    try {
      const res = deleteProject(req.params.id);
      return { ok: true, ...res };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });

  app.get<{
    Params: { id: string };
    Querystring: { mode?: string };
  }>('/api/projects/:id/export', async (req, reply) => {
    try {
      const rawMode = req.query.mode;
      if (rawMode === 'html') {
        const { html, filename } = exportProjectSingleHtml(req.params.id);
        reply.header('Content-Type', 'text/html; charset=utf-8');
        reply.header('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
        return reply.send(html);
      }

      const mode = rawMode === 'preview' ? 'preview' : 'pure';
      const { archive, filename } = createProjectZipArchive(req.params.id, mode);

      reply.header('Content-Type', 'application/zip');
      reply.header('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);

      archive.on('error', (err) => {
        req.log.error(err, 'ZIP 打包异常');
      });

      archive.finalize();
      return reply.send(archive);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('不存在') ? 404 : 400).send({ ok: false, error: msg });
    }
  });
}
