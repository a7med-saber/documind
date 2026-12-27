import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Plan, Purpose } from '@prisma/client';
import { Queue } from 'bullmq';
import * as nodemailer from 'nodemailer';

export type EmailJobData = {
  to: string;
  subject: string;
  text: string;
};

export type SubscriptionEmailEvent =
  'activated' | 'plan-changed' | 'canceled' | 'reactivated' | 'invoice-paid';

@Injectable()
export class EmailService {
  private readonly transporter: nodemailer.Transporter;
  private readonly from: string;

  constructor(
    @InjectQueue('email') private readonly queue: Queue<EmailJobData>,
    config: ConfigService,
  ) {
    const user = config.getOrThrow<string>('GMAIL_USER');
    this.from = `"DocuMind" <${user}>`;
    this.transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user,
        pass: config.getOrThrow<string>('GMAIL_APP_PASSWORD'),
      },
    });
  }

  queueOtp(to: string, code: string, purpose: Purpose) {
    const isVerify = purpose === Purpose.EMAIL_VERIFICATION;
    return this.queue.add('send-email', {
      to,
      subject: isVerify ? 'Verify your email' : 'Reset your password',
      text: [
        isVerify
          ? 'Use this code to verify your account:'
          : 'Use this code to reset your password:',
        '',
        code,
        '',
        'This code expires in 5 minutes. If you did not request this, ignore this email.',
      ].join('\n'),
    });
  }

  queueSubscriptionEmail(data: {
    email: string;
    event: SubscriptionEmailEvent;
    plan: Plan;
    periodEnd?: Date | null;
    jobId: string;
  }) {
    const plan = data.plan.toLowerCase();
    const end = data.periodEnd?.toISOString().slice(0, 10);

    const messages: Record<
      SubscriptionEmailEvent,
      { subject: string; text: string }
    > = {
      activated: {
        subject: 'Your subscription is active',
        text: `Your ${plan} plan is now active.`,
      },
      'plan-changed': {
        subject: 'Your subscription plan changed',
        text: `Your subscription is now on the ${plan} plan.`,
      },
      canceled: {
        subject: 'Your subscription cancellation',
        text: end
          ? `Your subscription is scheduled to end on ${end}.`
          : 'Your subscription has been canceled.',
      },
      reactivated: {
        subject: 'Your subscription is active again',
        text: `Your ${plan} subscription is active again.`,
      },
      'invoice-paid': {
        subject: 'Your subscription payment was received',
        text: `Your payment was received and your credits were refreshed for the ${plan} plan.`,
      },
    };

    return this.queue.add(
      'send-email',
      { to: data.email, ...messages[data.event] },
      { jobId: data.jobId },
    );
  }

  async sendNow(data: EmailJobData): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: data.to,
      subject: data.subject,
      text: data.text,
    });
  }
}
