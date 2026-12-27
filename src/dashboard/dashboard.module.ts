import { Module } from '@nestjs/common';

import { DocumentModule } from 'src/document/document.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { ConversationModule } from 'src/conversation/conversation.module';
import { SubscriptionModule } from 'src/subscription/subscription.module';
import { CollectionModule } from 'src/collection/collection.module';
import { UserModule } from 'src/user/user.module';

@Module({
  imports: [
    UserModule,
    CollectionModule,
    DocumentModule,
    ConversationModule,
    SubscriptionModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
