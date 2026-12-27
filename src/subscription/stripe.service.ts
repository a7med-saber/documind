import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Plan } from '@prisma/client';
import Stripe from 'stripe';

@Injectable()
export class StripeService {
  private readonly stripe: Stripe;
  private readonly logger = new Logger(StripeService.name);

  constructor(private readonly configService: ConfigService) {
    this.stripe = new Stripe(
      this.configService.getOrThrow<string>('STRIPE_SECRET_KEY'),
      {
        apiVersion: '2026-07-29.dahlia',
        timeout: 15_000,
        maxNetworkRetries: 1,
      },
    );
  }

  async createCustomer(params: {
    userId: string;
    email: string;
    name: string;
  }) {
    return this.stripe.customers.create(
      {
        email: params.email,
        name: params.name,
      },
      {
        idempotencyKey: `customer_${params.userId}`,
      },
    );
  }

  async createCheckoutSession(params: {
    customerId: string;
    userId: string;
    plan: Plan;
  }) {
    const priceId = this.getPriceId(params.plan);

    const session = await this.stripe.checkout.sessions.create(
      {
        customer: params.customerId,
        client_reference_id: params.userId,
        mode: 'subscription',
        payment_method_types: ['card'],
        line_items: [
          {
            price: priceId,
            quantity: 1,
          },
        ],
        success_url: `${this.configService.getOrThrow<string>(
          'FRONTEND_URL',
        )}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${this.configService.getOrThrow<string>(
          'FRONTEND_URL',
        )}/billing/cancel`,
      },
      {
        idempotencyKey: `checkout_${params.userId}_${params.plan}`,
      },
    );

    if (!session.url) {
      throw new Error('Failed to create checkout session');
    }

    return { id: session.id, url: session.url };
  }

  async expireCheckoutSession(sessionId: string): Promise<void> {
    try {
      await this.stripe.checkout.sessions.expire(sessionId);
    } catch (error) {
      this.logger.debug(
        `Could not expire Stripe session ${sessionId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async createPortalSession(customerId: string) {
    const session = await this.stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${this.configService.getOrThrow<string>(
        'FRONTEND_URL',
      )}/settings/billing`,
    });

    return session.url;
  }

  async cancelSubscription(subscriptionId: string) {
    return this.stripe.subscriptions.update(subscriptionId, {
      cancel_at_period_end: true,
    });
  }

  async reactivateSubscription(subscriptionId: string) {
    return this.stripe.subscriptions.update(subscriptionId, {
      cancel_at_period_end: false,
    });
  }

  async updateSubscription(data: {
    stripeSubscriptionId: string;
    subscriptionItemId: string;
    plan: Plan;
    prorationBehavior: Stripe.SubscriptionUpdateParams.ProrationBehavior;
  }) {
    const priceId = this.getPriceId(data.plan);

    return this.stripe.subscriptions.update(data.stripeSubscriptionId, {
      items: [
        {
          id: data.subscriptionItemId,
          price: priceId,
        },
      ],
      proration_behavior: data.prorationBehavior,
    });
  }

  async retrieveCheckoutSession(sessionId: string) {
    return this.stripe.checkout.sessions.retrieve(sessionId);
  }

  async retrieveSubscription(subscriptionId: string) {
    return this.stripe.subscriptions.retrieve(subscriptionId);
  }

  private getPriceId(plan: Plan): string {
    const key = `STRIPE_PRICE_ID_${plan}`;

    return this.configService.getOrThrow<string>(key);
  }

  constructWebhookEvent(payload: Buffer, signature: string) {
    return this.stripe.webhooks.constructEvent(
      payload,
      signature,
      this.configService.getOrThrow<string>('STRIPE_WEBHOOK_SECRET'),
    );
  }
}
