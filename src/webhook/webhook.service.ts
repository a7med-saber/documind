import { Injectable, Logger } from '@nestjs/common';
import { DocumentStatus } from '@prisma/client';
import { ErrorCode } from 'src/common/constants/error-code.constants';
import { DocumentService } from 'src/document/document.service';
import { StorageService } from 'src/storage/storage.service';
import { SubscriptionService } from 'src/subscription/subscription.service';
import Stripe from 'stripe';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);
  constructor(
    private readonly documentService: DocumentService,
    private readonly subscriptionService: SubscriptionService,
    private readonly storageService: StorageService,
  ) {}

  async handleMinio(eventName: string, key: string) {
    if (!eventName.startsWith('s3:ObjectCreated:')) {
      return;
    }

    const document = await this.documentService.getByStorageKey(key);

    if (document.status !== DocumentStatus.UPLOADING) {
      this.logger.debug(
        `Ignoring duplicate MinIO webhook for document ${document.id} (status=${document.status})`,
      );
      return;
    }

    const magicBytes = await this.storageService.getPartialObject(key, 4096);
    const { fileTypeFromBuffer } = await import('file-type');
    const result = await fileTypeFromBuffer(magicBytes);

    if (!result || result.mime !== 'application/pdf') {
      await this.documentService.transitionStatus(
        document.id,
        [DocumentStatus.UPLOADING],
        {
          status: DocumentStatus.FAILED,
          failure: {
            code: ErrorCode.DOCUMENT_INVALID_FILE_TYPE,
            message: 'The uploaded file is not a valid PDF document.',
          },
        },
      );

      this.logger.warn(
        `Rejected uploaded document ${document.id}: invalid PDF content`,
      );
      return;
    }

    await this.documentService.enqueueProcessing(
      document.id,
      document.storageKey,
    );
  }

  async handleStripe(event: Stripe.Event) {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;

        await this.subscriptionService.handleCheckoutCompleted(session);

        break;
      }

      case 'invoice.paid': {
        const invoice = event.data.object;

        await this.subscriptionService.handleInvoicePaid(invoice);

        break;
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object;

        await this.subscriptionService.handleSubscriptionUpdated(subscription);

        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object;

        await this.subscriptionService.handleSubscriptionDeleted(subscription);

        break;
      }
    }
  }
}
