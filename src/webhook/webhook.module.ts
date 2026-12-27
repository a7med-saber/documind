import { Module } from '@nestjs/common';
import { DocumentModule } from 'src/document/document.module';
import { WebhookController } from './webhook.controller';
import { WebhookService } from './webhook.service';
import { StorageModule } from 'src/storage/storage.module';
import { SubscriptionModule } from 'src/subscription/subscription.module';

@Module({
  imports: [StorageModule, DocumentModule, SubscriptionModule],
  providers: [WebhookService],
  controllers: [WebhookController],
})
export class WebhookModule {}
