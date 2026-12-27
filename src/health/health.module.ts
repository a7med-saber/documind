import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { PrismaModule } from 'src/prisma/prisma.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    TerminusModule,
    PrismaModule,
    BullModule.registerQueue({ name: 'email' }),
  ],
  controllers: [HealthController],
})
export class HealthModule {}
