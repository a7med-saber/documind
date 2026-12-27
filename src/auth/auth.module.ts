import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { UserModule } from '../user/user.module';
import { OtpService } from './otp.service';
import { TokenService } from './token.service';
import { OtpScheduler } from './otp.scheduler';
import { EmailModule } from 'src/email/email.module';

@Module({
  imports: [
    UserModule,
    EmailModule,
    JwtModule.register({
      global: true,
    }),
  ],

  providers: [AuthService, AuthGuard, OtpService, TokenService, OtpScheduler],
  controllers: [AuthController],

  exports: [AuthGuard],
})
export class AuthModule {}
