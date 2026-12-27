import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { StorageProcessor } from './storage.processor';
import { StorageService } from './storage.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'storage',
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: { count: 500 },
        removeOnFail: { count: 2000 },
      },
    }),
  ],
  providers: [StorageService, StorageProcessor],
  exports: [StorageService],
})
export class StorageModule {}
