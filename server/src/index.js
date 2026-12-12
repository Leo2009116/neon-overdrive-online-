// ============================================================
// NEON OVERDRIVE ONLINE // room server
// Cloudflare Worker + Durable Object (one DO per room code).
// The DO is a dumb relay + presence tracker: the host player's
// device still runs the match (authoritative), clients talk to
// the host through this server. No NAT traversal involved —
// everyone dials OUT to wss://<worker>/room/<CODE>.
//
// Protocol (JSON text frames):
//   Connect:  /room/<CODE>?role=host|client
//   Server -> you:   {type:"__welcome", yourId, role, hostId}
//                    {type:"__error", code:"code-taken"|"room-not-found"|"room-full"}
//   Host   -> server:{to:<clientId>|null, data:<game msg>}  (null = all clients)
//   Client -> server:{data:<game msg>}
//   Server -> host:  {from:<clientId>, data:<game msg>}
//                    {type:"__peer_join"|"__peer_close", from:<clientId>}
//   Server -> client:{from:<hostId>, data:<game msg>}
//                    {type:"__host_left"}
// Free plan: SQLite-backed DO class + WebSocket hibernation,
// so idle rooms cost ~nothing.
// ============================================================

const MAX_PLAYERS = 6; // host + 5 clients

function randId(prefix) {
  return prefix + Math.random().toString(36).slice(2, 10) +
    Date.now().toString(36).slice(-4);
}

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  sockets() {
    return this.ctx.getWebSockets();
  }

  meta(ws) {
    return ws.deserializeAttachment() || {};
  }

  hostSocket() {
    return this.sockets().find(ws => this.meta(ws).role === "host") || null;
  }

  clientSockets() {
    return this.sockets().filter(ws => this.meta(ws).role === "client");
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch (e) {}
  }

  fail(ws, code) {
    this.send(ws, { type: "__error", code });
    try { ws.close(4000, code); } catch (e) {}
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("expected websocket", { status: 426 });
    }
    const url = new URL(request.url);
    const role = url.searchParams.get("role") === "host" ? "host" : "client";
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.handleConnect(server, role);
    return new Response(null, { status: 101, webSocket: client });
  }

  // Split out from fetch() so tests can drive it with fake sockets.
  handleConnect(ws, role) {
    // Accept first: Cloudflare requires accept before send/close,
    // otherwise __error may never reach the client. Unattached
    // sockets are not counted by hostSocket()/clientSockets().
    this.ctx.acceptWebSocket(ws);
    const host = this.hostSocket();
    if (role === "host" && host) return this.fail(ws, "code-taken");
    if (role === "client" && !host) return this.fail(ws, "room-not-found");
    if (role === "client" && this.clientSockets().length >= MAX_PLAYERS - 1) {
      return this.fail(ws, "room-full");
    }
    const id = randId(role === "host" ? "host-" : "c-");
    ws.serializeAttachment({ id, role });
    const hostId = role === "host" ? id : this.meta(host).id;
    this.send(ws, { type: "__welcome", yourId: id, role, hostId });
    if (role === "client" && host) {
      this.send(host, { type: "__peer_join", from: id });
    }
  }

  webSocketMessage(ws, message) {
    const me = this.meta(ws);
    if (!me.id) return;
    let msg;
    try { msg = JSON.parse(message); } catch (e) { return; }
    if (!msg || typeof msg !== "object") return;
    if (me.role === "host" && msg.type === "__kick" && msg.to) {
      // Host rejected this client (in-match / room full): really
      // disconnect it so it stops occupying a slot / receiving.
      this.clientSockets().filter(c => this.meta(c).id === msg.to)
        .forEach(c => { try { c.close(4002, "kicked"); } catch (e) {} });
      return;
    }
    if (!("data" in msg)) return;
    if (me.role === "host") {
      const targets = msg.to
        ? this.clientSockets().filter(c => this.meta(c).id === msg.to)
        : this.clientSockets();
      targets.forEach(c => this.send(c, { from: me.id, data: msg.data }));
    } else {
      const host = this.hostSocket();
      if (host) this.send(host, { from: me.id, data: msg.data });
    }
  }

  webSocketClose(ws) {
    const me = this.meta(ws);
    if (me.role === "host") {
      // Host left: match is over for everyone.
      this.clientSockets().forEach(c => {
        this.send(c, { type: "__host_left" });
        try { c.close(4001, "host-left"); } catch (e) {}
      });
    } else if (me.role === "client") {
      const host = this.hostSocket();
      if (host) this.send(host, { type: "__peer_close", from: me.id });
    }
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/room\/([A-Za-z0-9]{4,10})$/);
    if (url.pathname === "/") {
      return new Response("Neon Overdrive room server OK", { status: 200 });
    }
    if (!match) return new Response("not found", { status: 404 });
    const code = match[1].toUpperCase();
    const id = env.ROOMS.idFromName(code);
    const stub = env.ROOMS.get(id);
    return stub.fetch(request);
  }
};
