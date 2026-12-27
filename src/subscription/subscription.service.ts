import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Plan, SubscriptionStatus } from '@prisma/client';
import { Transactional } from '@nestjs-cls/transactional';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';

import { ErrorCode } from 'src/common/constants/error-code.constants';
import {
  EmailService,
  type SubscriptionEmailEvent,
} from 'src/email/email.service';
import { REDIS_CLIENT } from 'src/redis/redis.module';
import { UserService } from 'src/user/user.service';

import { StripeService } from './stripe.service';
import { PLAN_CREDITS } from './subscription.constants';
import { SubscriptionRepository } from './subscription.repository';

const PAID_SUBSCRIPTION_STATUSES = new Set<SubscriptionStatus>([
  SubscriptionStatus.ACTIVE,
  SubscriptionStatus.TRIALING,
  SubscriptionStatus.PAST_DUE,
  SubscriptionStatus.UNPAID,
  SubscriptionStatus.PAUSED,
  SubscriptionStatus.INCOMPLETE,
]);

const UPGRADEABLE_SUBSCRIPTION_STATUSES = new Set<SubscriptionStatus>([
  SubscriptionStatus.ACTIVE,
  SubscriptionStatus.TRIALING,
]);

const CHECKOUT_LOCK_TTL_SECONDS = 180;

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    private readonly stripeService: StripeService,
    private readonly subscriptionRepository: SubscriptionRepository,
    private readonly userService: UserService,
    private readonly emailService: EmailService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async getByUserId(userId: string) {
    const subscription = await this.subscriptionRepository.findByUserId(userId);

    if (!subscription) {
      throw new NotFoundException({
        code: ErrorCode.SUBSCRIPTION_NOT_FOUND,
        message: 'Subscription not found.',
      });
    }

    return subscription;
  }

  async createCheckoutSession(data: { userId: string; plan: Plan }) {
    const { userId, plan } = data;

    if (plan === Plan.FREE) {
      throw new BadRequestException({
        code: ErrorCode.SUBSCRIPTION_INVALID_UPGRADE,
        message: 'The Free plan does not require checkout.',
      });
    }

    const lockKey = `checkout:lock:${userId}`;
    const lockValue = randomUUID();
    const acquired = await this.redis.set(
      lockKey,
      lockValue,
      'EX',
      CHECKOUT_LOCK_TTL_SECONDS,
      'NX',
    );

    if (!acquired) {
      throw new ConflictException(
        'A checkout session is already being created. Please wait a moment.',
      );
    }

    try {
      const user = await this.userService.getById(userId);

      const subscription =
        await this.subscriptionRepository.findByUserId(userId);

      if (
        subscription?.stripeSubscriptionId &&
        subscription.plan !== Plan.FREE &&
        PAID_SUBSCRIPTION_STATUSES.has(subscription.status)
      ) {
        throw new BadRequestException({
          code: ErrorCode.SUBSCRIPTION_ALREADY_ACTIVE,
          message: 'You already have a paid subscription.',
        });
      }

      const activeSessionKey = `checkout:session:${userId}`;
      const previousSessionId = await this.redis.get(activeSessionKey);
      if (previousSessionId) {
        await this.stripeService.expireCheckoutSession(previousSessionId);
      }

      let customerId = user.stripeCustomerId;

      if (!customerId) {
        const customer = await this.stripeService.createCustomer({
          userId,
          email: user.email,
          name: `${user.firstName} ${user.lastName}`,
        });

        customerId = customer.id;

        await this.userService.update(userId, {
          stripeCustomerId: customerId,
        });
      }

      const session = await this.stripeService.createCheckoutSession({
        customerId,
        userId,
        plan,
      });

      await this.redis.set(activeSessionKey, session.id, 'EX', 60 * 60 * 24);

      this.logger.log(
        `Checkout session created for user ${userId}, plan ${plan}`,
      );

      return session.url;
    } finally {
      await this.redis.eval(
        `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`,
        1,
        lockKey,
        lockValue,
      );
    }
  }

  async createPortalSession(userId: string) {
    const user = await this.userService.getById(userId);

    if (!user.stripeCustomerId) {
      throw new BadRequestException({
        code: ErrorCode.SUBSCRIPTION_CUSTOMER_NOT_FOUND,
        message: 'Your Stripe customer account could not be found.',
      });
    }

    return this.stripeService.createPortalSession(user.stripeCustomerId);
  }

  async cancel(userId: string): Promise<void> {
    const subscription = await this.getStripeSubscription(userId);

    await this.stripeService.cancelSubscription(
      subscription.stripeSubscriptionId!,
    );
    this.logger.log(`Subscription cancellation scheduled for user ${userId}`);
  }

  async reactivate(userId: string): Promise<void> {
    const subscription = await this.getStripeSubscription(userId);

    await this.stripeService.reactivateSubscription(
      subscription.stripeSubscriptionId!,
    );
    this.logger.log(`Subscription reactivated for user ${userId}`);
  }

  async changePlan(userId: string, newPlan: Plan) {
    if (newPlan === Plan.FREE) {
      throw new BadRequestException({
        code: ErrorCode.SUBSCRIPTION_INVALID_UPGRADE,
        message: 'Changing to the Free plan is not supported here.',
      });
    }

    const subscription = await this.getActiveSubscription(userId);
    const currentPlan = subscription.plan;

    if (currentPlan === newPlan) {
      throw new BadRequestException({
        code: ErrorCode.SUBSCRIPTION_PLAN_ALREADY_ACTIVE,
        message: 'You are already subscribed to this plan.',
      });
    }

    if (currentPlan === Plan.MAX) {
      throw new BadRequestException({
        code: ErrorCode.SUBSCRIPTION_DOWNGRADE_NOT_ALLOWED,
        message: 'Downgrading your current plan is not supported.',
      });
    }

    if (currentPlan !== Plan.PRO || newPlan !== Plan.MAX) {
      throw new BadRequestException({
        code: ErrorCode.SUBSCRIPTION_INVALID_UPGRADE,
        message: 'The selected plan is not a valid upgrade.',
      });
    }

    const stripeSubscription = await this.stripeService.retrieveSubscription(
      subscription.stripeSubscriptionId!,
    );

    const item = stripeSubscription.items.data[0];

    if (!item) {
      throw new Error(
        `Stripe subscription ${stripeSubscription.id} has no items`,
      );
    }

    const updatedSubscription = await this.stripeService.updateSubscription({
      stripeSubscriptionId: stripeSubscription.id,
      subscriptionItemId: item.id,
      plan: newPlan,
      prorationBehavior: 'always_invoice',
    });
    this.logger.log(
      `Subscription upgrade completed for user ${userId} to ${newPlan}`,
    );
    return updatedSubscription;
  }

  @Transactional()
  async grantPlan(userId: string, newPlan: Plan) {
    const subscription = await this.subscriptionRepository.findByUserId(userId);

    if (!subscription) {
      throw new NotFoundException({
        code: ErrorCode.SUBSCRIPTION_NOT_FOUND,
        message: 'Subscription not found.',
      });
    }

    if (subscription.plan === newPlan) {
      throw new BadRequestException({
        code: ErrorCode.SUBSCRIPTION_PLAN_ALREADY_ACTIVE,
        message: `The user is already on the ${newPlan} plan.`,
      });
    }
    if (
      subscription.stripeSubscriptionId &&
      PAID_SUBSCRIPTION_STATUSES.has(subscription.status)
    ) {
      throw new BadRequestException({
        code: ErrorCode.SUBSCRIPTION_ALREADY_ACTIVE,
        message:
          'Cannot grant a plan over an existing Stripe-managed subscription.',
      });
    }

    await this.subscriptionRepository.update(subscription.id, {
      plan: newPlan,
      status: SubscriptionStatus.ACTIVE,
      stripeSubscriptionId: null,
      stripePriceId: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    });

    await this.userService.setCredits(userId, PLAN_CREDITS[newPlan]);
    const user = await this.userService.getById(userId);
    await this.emailService.queueSubscriptionEmail({
      email: user.email,
      event: subscription.plan === Plan.FREE ? 'activated' : 'plan-changed',
      plan: newPlan,
      jobId: `admin_plan_${subscription.id}_${newPlan}_${Date.now()}`,
    });

    return { before: subscription.plan, after: newPlan };
  }

  async listForAdmin(page: number, limit: number) {
    const { items, total } = await this.subscriptionRepository.findManyForAdmin(
      page,
      limit,
    );

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async handleCheckoutCompleted(
    session: Stripe.Checkout.Session,
  ): Promise<void> {
    if (typeof session.subscription !== 'string') {
      throw new Error('Checkout session has no subscription ID');
    }

    if (!session.client_reference_id) {
      throw new Error('Checkout session has no client reference ID');
    }

    await this.synchronizeStripeSubscription(
      session.subscription,
      session.client_reference_id,
    );
  }

  async handleInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
    const subscriptionId = invoice.parent?.subscription_details?.subscription;

    if (typeof subscriptionId !== 'string') {
      return;
    }

    await this.withStripeSubscriptionLock(subscriptionId, async () => {
      const subscription =
        await this.subscriptionRepository.findByStripeSubscriptionId(
          subscriptionId,
        );

      if (!subscription) {
        throw new Error(
          `Subscription ${subscriptionId} not found in the database`,
        );
      }

      const stripeSubscription =
        await this.stripeService.retrieveSubscription(subscriptionId);
      const status = this.toSubscriptionStatus(stripeSubscription.status);
      const item = stripeSubscription.items.data[0];
      const ended =
        status === SubscriptionStatus.CANCELED ||
        status === SubscriptionStatus.INCOMPLETE_EXPIRED;

      if (!item && !ended) {
        throw new Error(`Stripe subscription ${subscriptionId} has no items`);
      }

      const plan = ended ? Plan.FREE : this.getPaidPlan(item.price);
      const applied = await this.subscriptionRepository.applyPaidInvoiceOnce(
        invoice.id,
        subscription.userId,
        PLAN_CREDITS[plan],
      );

      if (!applied) {
        this.logger.debug(`Ignoring duplicate paid invoice ${invoice.id}`);
        return;
      }

      this.logger.log(
        `Subscription credits refreshed for user ${subscription.userId} on plan ${plan}`,
      );
      const user = await this.userService.getById(subscription.userId);
      await this.emailService.queueSubscriptionEmail({
        email: user.email,
        event: 'invoice-paid',
        plan,
        jobId: `invoice_paid_${invoice.id}`,
      });
    });
  }

  async handleSubscriptionUpdated(
    stripeSubscription: Stripe.Subscription,
  ): Promise<void> {
    await this.synchronizeStripeSubscription(stripeSubscription.id);
  }

  async handleSubscriptionDeleted(
    stripeSubscription: Stripe.Subscription,
  ): Promise<void> {
    await this.synchronizeStripeSubscription(
      stripeSubscription.id,
      undefined,
      true,
    );
  }

  async getDashboardOverview(userId: string) {
    const subscription = await this.subscriptionRepository.findByUserId(userId);

    if (!subscription) {
      return null;
    }

    return {
      plan: subscription.plan,
      status: subscription.status,
      currentPeriodStart: subscription.currentPeriodStart,
      currentPeriodEnd: subscription.currentPeriodEnd,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    };
  }

  getGlobalStats() {
    return this.subscriptionRepository.getGlobalStats();
  }

  private async synchronizeStripeSubscription(
    stripeSubscriptionId: string,
    userId?: string,
    ignoreMissing = false,
  ): Promise<void> {
    await this.withStripeSubscriptionLock(stripeSubscriptionId, async () => {
      const subscriptionByStripeId =
        await this.subscriptionRepository.findByStripeSubscriptionId(
          stripeSubscriptionId,
        );
      const existingSubscription =
        subscriptionByStripeId ??
        (userId
          ? await this.subscriptionRepository.findByUserId(userId)
          : null);

      if (!existingSubscription && !userId) {
        if (ignoreMissing) {
          return;
        }

        throw new Error(
          `Subscription ${stripeSubscriptionId} not found in the database`,
        );
      }

      const stripeSubscription =
        await this.stripeService.retrieveSubscription(stripeSubscriptionId);
      const status = this.toSubscriptionStatus(stripeSubscription.status);
      const ended =
        status === SubscriptionStatus.CANCELED ||
        status === SubscriptionStatus.INCOMPLETE_EXPIRED;
      const item = stripeSubscription.items.data[0];

      if (!item && !ended) {
        throw new Error(
          `Stripe subscription ${stripeSubscriptionId} has no items`,
        );
      }

      const plan = ended || !item ? Plan.FREE : this.getPaidPlan(item.price);
      const targetUserId = existingSubscription?.userId ?? userId;

      if (!targetUserId) {
        throw new Error(
          `No user is associated with subscription ${stripeSubscriptionId}`,
        );
      }

      const data = {
        stripeSubscriptionId,
        stripePriceId: ended || !item ? null : item.price.id,
        plan,
        status,
        currentPeriodStart:
          ended || !item ? null : new Date(item.current_period_start * 1000),
        currentPeriodEnd:
          ended || !item ? null : new Date(item.current_period_end * 1000),
        cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
      };

      const credits =
        !existingSubscription || existingSubscription.plan !== plan
          ? PLAN_CREDITS[plan]
          : undefined;
      const emailEvent = this.getSubscriptionEmailEvent(
        existingSubscription,
        plan,
        status,
        data.cancelAtPeriodEnd,
      );

      await this.subscriptionRepository.persistStripeState(
        targetUserId,
        existingSubscription?.id,
        data,
        credits,
      );

      if (emailEvent) {
        const periodEnd =
          ended || !item ? null : new Date(item.current_period_end * 1000);
        const user = await this.userService.getById(targetUserId);
        await this.emailService.queueSubscriptionEmail({
          email: user.email,
          event: emailEvent,
          plan,
          periodEnd,
          jobId: `subscription_${stripeSubscriptionId}_${emailEvent}_${plan}_${status}_${periodEnd?.getTime() ?? 0}`,
        });
      }

      this.logger.log(
        `Subscription synchronized for user ${targetUserId}: plan ${plan}, status ${status}`,
      );
    });
  }

  private getSubscriptionEmailEvent(
    existingSubscription: {
      plan: Plan;
      status: SubscriptionStatus;
      cancelAtPeriodEnd: boolean;
    } | null,
    plan: Plan,
    status: SubscriptionStatus,
    cancelAtPeriodEnd: boolean,
  ): SubscriptionEmailEvent | undefined {
    if (!existingSubscription) {
      return plan === Plan.FREE ? undefined : 'activated';
    }

    const wasCanceled =
      existingSubscription.status === SubscriptionStatus.CANCELED ||
      existingSubscription.status === SubscriptionStatus.INCOMPLETE_EXPIRED;
    const isCanceled =
      status === SubscriptionStatus.CANCELED ||
      status === SubscriptionStatus.INCOMPLETE_EXPIRED;

    if (!wasCanceled && isCanceled) {
      return 'canceled';
    }
    if (
      wasCanceled &&
      !isCanceled &&
      (status === SubscriptionStatus.ACTIVE ||
        status === SubscriptionStatus.TRIALING)
    ) {
      return 'reactivated';
    }
    if (!existingSubscription.cancelAtPeriodEnd && cancelAtPeriodEnd) {
      return 'canceled';
    }
    if (existingSubscription.cancelAtPeriodEnd && !cancelAtPeriodEnd) {
      return 'reactivated';
    }
    if (existingSubscription.plan !== plan) {
      return existingSubscription.plan === Plan.FREE
        ? 'activated'
        : 'plan-changed';
    }
  }

  private async withStripeSubscriptionLock<T>(
    stripeSubscriptionId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const lockKey = `stripe:subscription:${stripeSubscriptionId}`;
    const lockValue = randomUUID();
    const acquired = await this.redis.set(lockKey, lockValue, 'EX', 60, 'NX');

    if (!acquired) {
      throw new ConflictException(
        'Subscription update is already being processed. Please retry.',
      );
    }

    try {
      return await operation();
    } finally {
      await this.redis.eval(
        `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`,
        1,
        lockKey,
        lockValue,
      );
    }
  }

  private async getStripeSubscription(userId: string) {
    const subscription = await this.subscriptionRepository.findByUserId(userId);

    if (
      !subscription?.stripeSubscriptionId ||
      subscription.plan === Plan.FREE ||
      subscription.status === SubscriptionStatus.CANCELED ||
      subscription.status === SubscriptionStatus.INCOMPLETE_EXPIRED
    ) {
      throw new NotFoundException({
        code: ErrorCode.SUBSCRIPTION_NOT_FOUND,
        message: 'No Stripe subscription found.',
      });
    }

    return subscription;
  }

  private async getActiveSubscription(userId: string) {
    const subscription = await this.subscriptionRepository.findByUserId(userId);

    if (
      !subscription?.stripeSubscriptionId ||
      subscription.plan === Plan.FREE ||
      !UPGRADEABLE_SUBSCRIPTION_STATUSES.has(subscription.status)
    ) {
      throw new NotFoundException({
        code: ErrorCode.SUBSCRIPTION_NOT_FOUND,
        message: 'No active paid subscription found.',
      });
    }

    return subscription;
  }

  private getPaidPlan(price: Stripe.Price): Plan {
    const product = price.product as Stripe.Product;
    const plan = product.metadata.plan;

    if (
      !plan ||
      !Object.values(Plan).includes(plan as Plan) ||
      plan === Plan.FREE
    ) {
      throw new Error(
        `Stripe price ${price.id} has invalid paid-plan metadata`,
      );
    }

    return plan as Plan;
  }

  private toSubscriptionStatus(
    status: Stripe.Subscription.Status,
  ): SubscriptionStatus {
    return status.toUpperCase() as SubscriptionStatus;
  }
}
