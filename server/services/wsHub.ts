import type { WebSocket } from 'ws';

export type WsEventType = 'PROJECT_UPDATED' | 'SVG_UPDATED' | 'MCP_LOG_NEW';

export interface WsMessage<T = unknown> {
  type: WsEventType;
  payload: T;
  timestamp: number;
}

class WsHub {
  private clients = new Set<WebSocket>();

  addClient(ws: WebSocket): void {
    this.clients.add(ws);
    ws.on('close', () => {
      this.clients.delete(ws);
    });
    ws.on('error', () => {
      this.clients.delete(ws);
    });
  }

  broadcast<T>(type: WsEventType, payload: T): void {
    if (this.clients.size === 0) return;
    const message: WsMessage<T> = {
      type,
      payload,
      timestamp: Date.now()
    };
    const serialized = JSON.stringify(message);
    for (const client of this.clients) {
      if (client.readyState === 1) {
        try {
          client.send(serialized);
        } catch {
          this.clients.delete(client);
        }
      }
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }
}

export const wsHub = new WsHub();
