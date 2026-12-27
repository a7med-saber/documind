import { Module } from '@nestjs/common';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';
import { SubscriptionRepository } from './subscription.repository';
import { UserModule } from '../user/user.module';
import { StripeService } from './stripe.service';
import { EmailModule } from 'src/email/email.module';

@Module({
  imports: [UserModule, EmailModule],
  controllers: [SubscriptionController],
  providers: [SubscriptionService, SubscriptionRepository, StripeService],
  exports: [SubscriptionService, StripeService],
})
export class SubscriptionModule {}
