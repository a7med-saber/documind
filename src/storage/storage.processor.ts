import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { StorageService } from './storage.service';

export type DeleteObjectJobData = {
  storageKey: string;
};

@Processor('storage')
export class StorageProcessor extends WorkerHost {
  private readonly logger = new Logger(StorageProcessor.name);

  constructor(private readonly storageService: StorageService) {
    super();
  }

  async process(job: Job<DeleteObjectJobData>): Promise<void> {
    const { storageKey } = job.data;

    if (!storageKey || typeof storageKey !== 'string') {
      this.logger.warn(
        `Skipping invalid storage job ${job.id}: missing storageKey`,
      );
      return;
    }

    await this.storageService.deleteObject(storageKey);
    this.logger.debug(`Deleted storage object "${storageKey}"`);
  }
}
