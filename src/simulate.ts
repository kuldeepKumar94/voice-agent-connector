import { WebSocket } from "ws";

const ws = new WebSocket(process.env.URL ?? "ws://localhost:8080", {
  headers: { "x-api-key": process.env.API_KEY ?? "" },
});

ws.on("open", () => ws.send(JSON.stringify({ type: "open" })));
ws.on("message", (data: Buffer, isBinary) => {
  console.log(isBinary ? `audio: ${data.length} bytes` : data.toString());
  if (isBinary || JSON.parse(data.toString()).type !== "opened") return;
  let sent = 0;
  const timer = setInterval(() => {
    ws.send(Buffer.alloc(1600, 0xff)); // 200 ms of silence
    if (++sent === 15) {
      clearInterval(timer);
      ws.send(JSON.stringify({ type: "close" }));
    }
  }, 200);
});
