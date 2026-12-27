import { Injectable } from '@nestjs/common';
import { ConversationService } from 'src/conversation/conversation.service';
import { DocumentService } from 'src/document/document.service';
import { SubscriptionService } from 'src/subscription/subscription.service';
import { UserService } from 'src/user/user.service';
import { CollectionService } from 'src/collection/collection.service';

@Injectable()
export class DashboardService {
  constructor(
    private readonly userService: UserService,
    private readonly collectionService: CollectionService,
    private readonly documentService: DocumentService,
    private readonly conversationService: ConversationService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  async getDashboard(userId: string) {
    const [user, collections, documents, conversations, subscription] =
      await Promise.all([
        this.userService.getDashboardOverview(userId),
        this.collectionService.getDashboardOverview(userId),
        this.documentService.getDashboardOverview(userId),
        this.conversationService.getDashboardOverview(userId),
        this.subscriptionService.getDashboardOverview(userId),
      ]);

    return {
      user,
      collections,
      documents,
      conversations,
      subscription,
    };
  }
}
