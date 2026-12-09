class WsHub {
    clients = new Set();
    addClient(ws) {
        this.clients.add(ws);
        ws.on('close', () => {
            this.clients.delete(ws);
        });
        ws.on('error', () => {
            this.clients.delete(ws);
        });
    }
    broadcast(type, payload) {
        if (this.clients.size === 0)
            return;
        const message = {
            type,
            payload,
            timestamp: Date.now()
        };
        const serialized = JSON.stringify(message);
        for (const client of this.clients) {
            if (client.readyState === 1) {
                try {
                    client.send(serialized);
                }
                catch {
                    this.clients.delete(client);
                }
            }
        }
    }
    getClientCount() {
        return this.clients.size;
    }
}
export const wsHub = new WsHub();
