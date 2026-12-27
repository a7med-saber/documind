import { Injectable, Logger } from '@nestjs/common';
import { Plan, UserRole } from '@prisma/client';
import { CollectionService } from 'src/collection/collection.service';
import { ConversationService } from 'src/conversation/conversation.service';
import { DocumentService } from 'src/document/document.service';
import { SubscriptionService } from 'src/subscription/subscription.service';
import { UserService } from 'src/user/user.service';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly userService: UserService,
    private readonly collectionService: CollectionService,
    private readonly documentService: DocumentService,
    private readonly conversationService: ConversationService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  async getDashboardStats() {
    const [users, documents, subscriptions, collections, conversations] =
      await Promise.all([
        this.userService.getGlobalStats(),
        this.documentService.getGlobalStats(),
        this.subscriptionService.getGlobalStats(),
        this.collectionService.getGlobalStats(),
        this.conversationService.getGlobalStats(),
      ]);

    return {
      users,
      documents,
      subscriptions,
      collections,
      conversations,
    };
  }

  getUsers(page: number, limit: number) {
    return this.userService.listForAdmin(page, limit);
  }

  async getUserDetails(userId: string) {
    const [
      user,
      collectionsCount,
      documentsCount,
      conversationsCount,
      storageUsedBytes,
      subscription,
    ] = await Promise.all([
      this.userService.getById(userId),
      this.collectionService.countByUserId(userId),
      this.documentService.countByUserId(userId),
      this.conversationService.countByUserId(userId),
      this.documentService.getStorageUsedByUserId(userId),
      this.subscriptionService.getByUserId(userId),
    ]);

    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
      isVerified: user.isVerified,
      credits: user.credits,
      storage: {
        usedBytes: storageUsedBytes,
      },
      stats: {
        collections: collectionsCount,
        documents: documentsCount,
        conversations: conversationsCount,
      },
      subscription: subscription
        ? {
            plan: subscription.plan,
            status: subscription.status,
            currentPeriodEnd: subscription.currentPeriodEnd,
          }
        : null,
      createdAt: user.createdAt,
    };
  }

  async changeUserRole(adminId: string, userId: string, newRole: UserRole) {
    const change = await this.userService.changeRole(userId, newRole);
    this.logger.log(
      `Admin ${adminId} changed role for user ${userId} from ${change.before} to ${change.after}`,
    );
    return change;
  }

  async changeUserPlan(adminId: string, userId: string, newPlan: Plan) {
    const change = await this.subscriptionService.grantPlan(userId, newPlan);
    this.logger.log(
      `Admin ${adminId} changed plan for user ${userId} from ${change.before} to ${change.after}`,
    );
    return change;
  }

  async changeUserCredits(adminId: string, userId: string, amount: number) {
    const change = await this.userService.adjustCredits(userId, amount);
    this.logger.log(
      `Admin ${adminId} changed credits for user ${userId} from ${change.before} to ${change.after}`,
    );
    return change;
  }

  getDocuments(page: number, limit: number) {
    return this.documentService.listForAdmin(page, limit);
  }

  getDocumentDetails(documentId: string) {
    return this.documentService.getByIdForAdmin(documentId);
  }

  async deleteDocument(adminId: string, documentId: string) {
    const deletedDocument =
      await this.documentService.deleteForAdmin(documentId);
    this.logger.log(`Admin ${adminId} deleted document ${documentId}`);
    return deletedDocument;
  }

  getSubscriptions(page: number, limit: number) {
    return this.subscriptionService.listForAdmin(page, limit);
  }
}
