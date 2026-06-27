import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { OpenCodeService } from './opencode.service';
import { Public } from '../common/api-key.guard';

@Controller('api')
export class OpenCodeController {
  constructor(private readonly openCodeService: OpenCodeService) {}

  /**
   * GET /api/providers
   * Returns all providers and their available models from OpenCode.
   */
  @Get('providers')
  async getProviders() {
    try {
      const providers = await this.openCodeService.getProviders();
      return providers;
    } catch (error) {
      throw new HttpException(
        {
          status: 'error',
          message:
            'Failed to fetch providers. Is the OpenCode server running on localhost:4096?',
          detail: error.message,
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /**
   * GET /api/sessions
   * Returns all existing sessions.
   */
  @Get('sessions')
  async listSessions() {
    try {
      const sessions = await this.openCodeService.listSessions();
      return sessions;
    } catch (error) {
      throw new HttpException(
        {
          status: 'error',
          message: 'Failed to list sessions',
          detail: error.message,
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /**
   * GET /api/sessions/:id/messages
   * Returns all messages for a specific session.
   */
  @Get('sessions/:id/messages')
  async getSessionMessages(@Param('id') id: string) {
    try {
      const messages = await this.openCodeService.getSessionMessages(id);
      return messages;
    } catch (error) {
      throw new HttpException(
        {
          status: 'error',
          message: 'Failed to fetch session messages',
          detail: error.message,
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /**
   * POST /api/chat
   * Send a message to OpenCode and get a response.
   * Supports model selection, reasoning mode, and reasoning effort.
   */
  @Post('chat')
  async sendMessage(
    @Body()
    body: {
      message: string;
      sessionId?: string;
      providerId?: string;
      modelId?: string;
      reasoning?: boolean;
      reasoningEffort?: 'low' | 'medium' | 'high';
    },
  ) {
    if (!body.message || typeof body.message !== 'string') {
      throw new HttpException(
        { status: 'error', message: 'message field is required (string)' },
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      const result = await this.openCodeService.sendMessage(
        body.message,
        body.sessionId,
        body.providerId,
        body.modelId,
        body.reasoning,
        body.reasoningEffort,
      );
      return {
        status: 'ok',
        ...result,
      };
    } catch (error) {
      throw new HttpException(
        {
          status: 'error',
          message: 'Failed to send message to OpenCode',
          detail: error.message,
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /**
   * GET /api/health
   * Check if the OpenCode server is reachable.
   */
  @Public()
  @Get('health')
  async healthCheck() {
    return this.openCodeService.healthCheck();
  }
}
