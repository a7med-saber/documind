import {
  Controller,
  Post,
  Body,
  Headers,
  UnauthorizedException,
  RawBody,
} from '@nestjs/common';
import { Public } from 'src/auth/public.decorator';
import { WebhookService } from './webhook.service';
import type { MinioEvent } from './minio.types';
import { StripeService } from 'src/subscription/stripe.service';

@Controller('webhooks')
@Public()
export class WebhookController {
  constructor(
    private readonly webhookService: WebhookService,
    private readonly stripeService: StripeService,
  ) {}

  @Post('minio')
  async handleMinioWebhook(
    @Headers('authorization') authorization: string,
    @Body() event: MinioEvent,
  ) {
    if (authorization !== `Bearer ${process.env.MINIO_WEBHOOK_SECRET}`) {
      throw new UnauthorizedException();
    }
    await Promise.all(
      (event.Records ?? []).map((record) =>
        this.webhookService.handleMinio(
          record.eventName,
          decodeURIComponent(record.s3.object.key),
        ),
      ),
    );
    return { ok: true };
  }

  @Post('stripe')
  async handleStipeWebhook(
    @RawBody() rawBody: Buffer,
    @Headers('stripe-signature') signature: string,
  ) {
    const event = this.stripeService.constructWebhookEvent(rawBody, signature);

    await this.webhookService.handleStripe(event);
    return { received: true };
  }
}
