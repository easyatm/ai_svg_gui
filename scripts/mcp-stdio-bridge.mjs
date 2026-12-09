#!/usr/bin/env node
/**
 * 极简 MCP stdio <-> Streamable HTTP 兼容桥接脚本
 * 将旧版仅支持 stdio 的 MCP 客户端请求转发至 http://localhost:31209/mcp/gui
 * 如服务端配置了访问 Token，可通过环境变量 MCP_ACCESS_TOKEN 或在 MCP_HTTP_URL 中附带 /{token}
 */
import readline from 'node:readline';

const targetUrl = process.env.MCP_HTTP_URL || process.argv[2] || 'http://localhost:31209/mcp/gui';
const accessToken = (process.env.MCP_ACCESS_TOKEN || '').trim();
let sessionId = null;

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});

async function forwardJsonRpc(line) {
  const trimmed = line.trim();
  if (!trimmed) return;

  let payload;
  try {
    payload = JSON.parse(trimmed);
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: `Parse error: ${err.message}` }
      }) + '\n'
    );
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream'
  };
  if (sessionId) {
    headers['mcp-session-id'] = sessionId;
  }
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    const nextSid = res.headers.get('mcp-session-id');
    if (nextSid) sessionId = nextSid;

    const contentType = res.headers.get('content-type') || '';
    if (res.status === 202 || res.status === 204) {
      return;
    }

    if (contentType.includes('text/event-stream')) {
      const text = await res.text();
      for (const chunk of text.split(/\r?\n\r?\n/)) {
        const dataLines = chunk
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim());
        if (dataLines.length > 0) {
          const dataStr = dataLines.join('\n').trim();
          if (dataStr) process.stdout.write(dataStr + '\n');
        }
      }
      return;
    }

    const text = await res.text();
    if (text.trim()) {
      process.stdout.write(text.trim() + '\n');
    }
  } catch (err) {
    if (payload && payload.id !== undefined) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: payload.id,
          error: { code: -32603, message: `Bridge forward error: ${err.message}` }
        }) + '\n'
      );
    }
  }
}

rl.on('line', (line) => {
  forwardJsonRpc(line);
});
