import { createServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import type { Agent, AgentReply } from "./agent.js";

const CHUNK_BYTES = 8000; // 1 s of 8 kHz PCMU audio
const MAX_BUFFERED = 1_000_000;

export interface Options { agent: Agent; apiKey: string; agentTimeoutMs?: number }

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("agent timeout")), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

export function createConnector({ agent, apiKey, agentTimeoutMs = 3000 }: Options) {
  let draining = false;
  const http = createServer((req, res) => {
    const ok = req.url === "/healthz" || (req.url === "/readyz" && !draining);
    res.writeHead(ok ? 200 : 503).end();
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  http.on("upgrade", (req, socket, head) => {
    if (draining || req.headers["x-api-key"] !== apiKey) {
      socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => session(ws));
  });

  function session(ws: WebSocket) {
    let open = false;
    let ended = false;
    let pending: Buffer[] = [];
    let size = 0;
    let queue = Promise.resolve(); // keeps replies in order

    const send = (message: object) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    };
    const handoff = (reason: string) => {
      if (ended) return;
      ended = true;
      send({ type: "handoff", reason });
      ws.close(1000);
    };

    const handle = async (audio: Buffer) => {
      if (ended) return;
      let reply: AgentReply;
      try {
        reply = await withTimeout(agent.respond(audio), agentTimeoutMs);
      } catch {
        return handoff("agent_unavailable");
      }
      if (ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > MAX_BUFFERED) return handoff("slow_consumer");
      if (reply.audio) ws.send(reply.audio);
      if (reply.handoff) handoff(reply.handoff);
    };

    ws.on("error", () => ws.terminate());
    ws.on("message", (data: Buffer, isBinary) => {
      if (isBinary) {
        if (!open || ended) return;
        pending.push(data);
        size += data.length;
        if (size < CHUNK_BYTES) return;
        const audio = Buffer.concat(pending);
        pending = [];
        size = 0;
        queue = queue.then(() => handle(audio));
        return;
      }
      let type: unknown;
      try {
        type = JSON.parse(data.toString())?.type;
      } catch {
        return ws.close(1007, "invalid JSON");
      }
      if (type === "open") { open = true; send({ type: "opened" }); }
      else if (type === "ping") send({ type: "pong" });
      else if (type === "close") {
        queue = queue.then(() => { send({ type: "closed" }); ws.close(1000); });
      }
    });
  }

  /** Stop taking calls, let live ones finish, then hand off what is left. */
  async function drain(graceMs: number) {
    draining = true;
    const deadline = Date.now() + graceMs;
    while (wss.clients.size > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    for (const ws of wss.clients) {
      ws.send(JSON.stringify({ type: "handoff", reason: "server_shutdown" }));
      ws.close(1001);
    }
    http.close();
  }

  return { http, drain };
}
