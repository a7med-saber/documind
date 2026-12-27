import { Module } from '@nestjs/common';

import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

import { UserModule } from 'src/user/user.module';
import { DocumentModule } from 'src/document/document.module';
import { SubscriptionModule } from 'src/subscription/subscription.module';
import { CollectionModule } from 'src/collection/collection.module';
import { ConversationModule } from 'src/conversation/conversation.module';

@Module({
  imports: [
    UserModule,
    DocumentModule,
    SubscriptionModule,
    CollectionModule,
    ConversationModule,
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
