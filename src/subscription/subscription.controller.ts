import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { ChangePlanDto } from './dto/change-plan.dto';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { SubscriptionService } from './subscription.service';

@Controller('subscriptions')
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @Get('me')
  getCurrent(@CurrentUser('id') userId: string) {
    return this.subscriptionService.getByUserId(userId);
  }

  @Post('checkout')
  createCheckoutSession(
    @Body() dto: CreateCheckoutDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.subscriptionService.createCheckoutSession({ userId, ...dto });
  }

  @Post('portal')
  createPortalSession(@CurrentUser('id') userId: string) {
    return this.subscriptionService.createPortalSession(userId);
  }

  @Patch('cancel')
  cancel(@CurrentUser('id') userId: string) {
    return this.subscriptionService.cancel(userId);
  }

  @Patch('reactivate')
  reactivate(@CurrentUser('id') userId: string) {
    return this.subscriptionService.reactivate(userId);
  }

  @Patch('plan')
  async changePlan(
    @CurrentUser('id') userId: string,
    @Body() dto: ChangePlanDto,
  ): Promise<void> {
    await this.subscriptionService.changePlan(userId, dto.plan);
  }
}
