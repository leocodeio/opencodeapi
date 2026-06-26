import { Module } from '@nestjs/common';
import { OpenCodeService } from './opencode.service';
import { OpenCodeController } from './opencode.controller';
import { ConfigModule } from '@nestjs/config';

@Module({
  imports: [ConfigModule],
  controllers: [OpenCodeController],
  providers: [OpenCodeService],
  exports: [OpenCodeService],
})
export class OpenCodeModule {}
