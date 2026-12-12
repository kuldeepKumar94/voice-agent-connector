export interface AgentReply { audio?: Buffer; handoff?: string }

/** The seam for the real agent platform (speech-to-text, LLM, text-to-speech). */
export interface Agent { respond(audio: Buffer): Promise<AgentReply> }

export class EchoAgent implements Agent {
  async respond(audio: Buffer): Promise<AgentReply> {
    return { audio };
  }
}
