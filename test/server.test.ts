import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { WebSocket } from "ws";
import { EchoAgent, type Agent } from "../src/agent.js";
import { createConnector } from "../src/server.js";

async function call(agent: Agent) {
  const connector = createConnector({ agent, apiKey: "k", agentTimeoutMs: 50 });
  connector.http.listen(0);
  await once(connector.http, "listening");
  const { port } = connector.http.address() as AddressInfo;
  const ws = new WebSocket(`ws://localhost:${port}`, { headers: { "x-api-key": "k" } });
  await once(ws, "open");
  ws.send(JSON.stringify({ type: "open" }));
  await once(ws, "message");
  ws.send(Buffer.alloc(8000, 1));
  const [data, isBinary] = await once(ws, "message");
  ws.terminate();
  await connector.drain(1000);
  return { data: data as Buffer, isBinary: isBinary as boolean };
}

test("returns audio from the agent", async () => {
  const reply = await call(new EchoAgent());
  assert.equal(reply.isBinary, true);
  assert.equal(reply.data.length, 8000);
});

test("hands off when the agent hangs", async () => {
  const reply = await call({ respond: () => new Promise(() => {}) });
  assert.deepEqual(JSON.parse(reply.data.toString()), {
    type: "handoff", reason: "agent_unavailable",
  });
});
