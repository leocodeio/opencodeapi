import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface Provider {
  id: string;
  name: string;
  source: 'env' | 'config' | 'custom' | 'api';
  models: Record<string, Model>;
}

export interface Model {
  id: string;
  name: string;
  limit: { context: number; output: number };
  status: string;
}

export interface SessionInfo {
  id: string;
  title: string;
  time: { created: number; updated: number };
}

export interface PromptResponse {
  info: {
    id: string;
    role: string;
    modelID: string;
    providerID: string;
  };
  parts: Array<{ type: string; text?: string }>;
}

@Injectable()
@Injectable()
export class OpenCodeService implements OnModuleInit {
  private readonly logger = new Logger(OpenCodeService.name);
  private baseURL: string;
  private _connected = false;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    this.baseURL =
      this.configService.get<string>('OPENCODE_BASE_URL') ||
      'http://localhost:4096';
    this.logger.log(`Connecting to OpenCode server at ${this.baseURL}`);
  }

  get connected(): boolean {
    return this._connected;
  }

  private get apiBase(): string {
    return this.baseURL.endsWith('/') ? this.baseURL.slice(0, -1) : this.baseURL;
  }

  /**
   * Fetch all providers and their models from the OpenCode server.
   */
  async getProviders() {
    try {
      const res = await fetch(`${this.apiBase}/config/providers`);
      if (!res.ok) throw new Error(`OpenCode server returned ${res.status}`);
      const data = await res.json();
      this._connected = true;
      return data;
    } catch (error) {
      this._connected = false;
      this.logger.error('Failed to fetch providers', error);
      throw error;
    }
  }

  /**
   * List all existing sessions.
   */
  async listSessions() {
    try {
      const res = await fetch(`${this.apiBase}/session`);
      if (!res.ok) throw new Error(`OpenCode server returned ${res.status}`);
      const data: SessionInfo[] = await res.json();
      return data;
    } catch (error) {
      this.logger.error('Failed to list sessions', error);
      throw error;
    }
  }

  /**
   * Fetch all messages for a session.
   */
  async getSessionMessages(sessionId: string) {
    try {
      const res = await fetch(`${this.apiBase}/session/${sessionId}/message`);
      if (!res.ok) throw new Error(`OpenCode server returned ${res.status}`);
      const data = await res.json();
      return data;
    } catch (error) {
      this.logger.error('Failed to fetch session messages', error);
      throw error;
    }
  }

  /**
   * Send a text message with optional model selection, reasoning mode, and reasoning effort.
   * Creates a session if none provided.
   */
  async sendMessage(
    message: string,
    sessionId?: string,
    providerId?: string,
    modelId?: string,
    reasoning?: boolean,
    reasoningEffort?: 'low' | 'medium' | 'high',
  ) {
    try {
      let id = sessionId;

      // Create session if needed
      if (!id) {
        const createRes = await fetch(`${this.apiBase}/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: `Chat ${new Date().toISOString()}` }),
        });
        if (!createRes.ok) throw new Error(`Session create returned ${createRes.status}`);
        const newSession: SessionInfo = await createRes.json();
        id = newSession.id;
      }

      // Build request body matching SessionChatParams from the OpenCode API.
      // modelID and providerID are required by the API for selecting the correct model.
      const body: Record<string, unknown> = {
        parts: [{ type: 'text', text: message }],
        modelID: modelId,
        providerID: providerId,
      };

      // Reasoning mode — certain models (e.g. OpenAI o-series, DeepSeek R1)
      // support a dedicated reasoning mode. When enabled, the server may
      // opt into extended thinking / chain-of-thought generation.
      if (reasoning) {
        body.mode = 'reasoning';
      }

      // Reasoning effort — supported by models like o3-mini, o1-mini.
      // Values: low, medium, high. Passed through to the AI SDK provider options.
      if (reasoningEffort) {
        body.reasoningEffort = reasoningEffort;
      }

      // Send message via the OpenCode session/message endpoint
      const promptRes = await fetch(`${this.apiBase}/session/${id}/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!promptRes.ok) throw new Error(`Prompt returned ${promptRes.status}`);
      const data: PromptResponse = await promptRes.json();

      return { sessionId: id, response: data };
    } catch (error) {
      this.logger.error('Failed to send message', error);
      throw error;
    }
  }

  /**
   * Health check - verify the OpenCode server is reachable.
   */
  async healthCheck() {
    try {
      const res = await fetch(`${this.apiBase}/config/providers`, {
        method: 'GET',
        signal: AbortSignal.timeout(3000),
      });
      this._connected = res.ok;
      if (res.ok) {
        return { status: 'ok', connected: true };
      }
      return { status: 'error', connected: false, message: `HTTP ${res.status}` };
    } catch (error) {
      this._connected = false;
      return {
        status: 'error',
        connected: false,
        message: (error as Error).message,
      };
    }
  }
}
