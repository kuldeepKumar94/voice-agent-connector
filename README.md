# Voice agent connector

A learning prototype in TypeScript: streams call audio over WebSocket to a pluggable AI agent, with human handoff.

The protocol is a simplified one inspired by Genesys AudioHook. It is **not** compatible with Genesys Cloud. The agent only echoes audio.

## Architecture (target)

Solid lines exist in this repo. Dotted lines are planned.

```mermaid
flowchart LR
  C[Caller] -.-> G[Genesys Architect]
  G -. secure WebSocket .-> W[Connector on AKS]
  S[Call simulator] --> W
  W --> A[Agent adapter: echo]
  A -.-> P[STT / LLM / TTS]
  W -.-> R[(Redis session state)]
  W -.-> E[Event Hubs]
  G -.-> H[Human queue]
```

## Call flow

```mermaid
sequenceDiagram
  participant G as Caller side
  participant C as Connector
  participant A as Agent
  G->>C: connect with API key
  G->>C: open
  C-->>G: opened
  loop each second of audio
    G->>C: audio frames
    C->>A: respond(audio)
    alt reply in time
      A-->>C: audio
      C-->>G: audio
    else error or timeout
      C-->>G: handoff
      C-->>G: close socket
    end
  end
  G->>C: close
  C-->>G: closed
```

## Run locally

You need [Node.js](https://nodejs.org) 22 or newer (`node -v`). Azure and Docker are not needed.

```bash
git clone https://github.com/kuldeepKumar94/voice-agent-connector.git
cd voice-agent-connector
npm ci
npm test        # builds, then runs 2 tests
```

Start the server in one terminal.

macOS, Linux or Git Bash:

```bash
API_KEY=dev npm start
```

Windows PowerShell:

```powershell
$env:API_KEY="dev"; npm start
```

In a second terminal, run the call simulator.

macOS, Linux or Git Bash:

```bash
API_KEY=dev npm run simulate
```

Windows PowerShell:

```powershell
$env:API_KEY="dev"; npm run simulate
```

Expected output:

```text
{"type":"opened"}
audio: 8000 bytes
audio: 8000 bytes
audio: 8000 bytes
{"type":"closed"}
```

Health check: http://localhost:8080/healthz returns status 200 with an empty page.

After changing code, run `npm run build` and restart the server.

### With Docker (optional)

```bash
docker build -t voice-connector .
docker run --rm -p 8080:8080 -e API_KEY=dev voice-connector
```

### Troubleshooting

- `API_KEY is required`: set the variable in the server terminal.
- `401`: the two terminals use different keys.
- `EADDRINUSE`: port 8080 is busy. Set `PORT=8081` for the server and `URL=ws://localhost:8081` for the simulator.

## Deploy to AKS

```bash
az acr build -r REGISTRY -t voice-connector:0.1.0 .
az aks update -g RG -n CLUSTER --attach-acr REGISTRY
kubectl create secret generic voice-connector --from-literal=api-key=YOUR_KEY
kubectl apply -f k8s/app.yaml
kubectl port-forward svc/voice-connector 8080:80
```

Replace `REGISTRY` in `k8s/app.yaml` first. A public endpoint also needs an ingress with TLS.

## Limits and next steps

- A crashed pod drops its live calls.
- No barge-in, no real speech models, no metrics or autoscaling.
