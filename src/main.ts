import { EchoAgent } from "./agent.js";
import { createConnector } from "./server.js";

const apiKey = process.env.API_KEY;
if (!apiKey) throw new Error("API_KEY is required");

const { http, drain } = createConnector({ agent: new EchoAgent(), apiKey });
const port = Number(process.env.PORT ?? 8080);
http.listen(port, () => console.log(`listening on ${port}`));
process.once("SIGTERM", () => void drain(Number(process.env.DRAIN_MS ?? 280_000)));
