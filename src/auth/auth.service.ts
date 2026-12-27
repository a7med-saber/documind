import {
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { UserService } from 'src/user/user.service';
import { OtpService } from './otp.service';
import { TokenService } from './token.service';
import { Purpose, User } from '@prisma/client';
import { ErrorCode } from 'src/common/constants/error-code.constants';
import { Transactional } from '@nestjs-cls/transactional';
import { EmailService } from 'src/email/email.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly userService: UserService,
    private readonly otpService: OtpService,
    private readonly tokenService: TokenService,
    private readonly emailService: EmailService,
  ) {}

  async register(
    email: string,
    password: string,
    firstName: string,
    lastName: string,
  ): Promise<{ message: string }> {
    const passwordHash = await this.hashPassword(password);
    const user = await this.userService.create({
      email,
      password: passwordHash,
      firstName,
      lastName,
    });

    this.logger.log(`User ${user.id} registered`);

    return {
      message: 'Account created. Request an otp to verify your account.',
    };
  }

  async login(
    email: string,
    password: string,
  ): Promise<{ user: User; accessToken: string; refreshToken: string }> {
    const user = await this.userService.findByEmail(email);

    if (!user) {
      this.logger.warn('Login rejected: account not found');
      throw new NotFoundException({
        code: ErrorCode.USER_NOT_FOUND,
        message: 'User not found',
      });
    }

    const passwordMatches = await this.comparePassword(password, user.password);
    if (!passwordMatches) {
      this.logger.warn('Login rejected: invalid credentials');
      throw new UnauthorizedException({
        code: ErrorCode.INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }

    if (!user.isVerified) {
      this.logger.warn(`Login rejected: account ${user.id} is not verified`);
      throw new UnauthorizedException({
        code: ErrorCode.ACCOUNT_NOT_VERIFIED,
        message: 'Please verify your email first',
      });
    }

    const accessToken = await this.tokenService.generateAccessToken(
      user.id,
      user.role,
    );
    const refreshToken = await this.tokenService.generateRefreshToken(user.id);

    this.logger.log(`User ${user.id} logged in`);

    return { user, accessToken, refreshToken };
  }

  async refresh(
    refreshToken: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      return await this.tokenService.rotateRefreshToken(refreshToken);
    } catch {
      throw new UnauthorizedException({
        code: ErrorCode.INVALID_REFRESH_TOKEN,
        message: 'Refresh token is invalid or expired',
      });
    }
  }

  async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;
    await this.tokenService.revokeRefreshToken(refreshToken);
  }

  async requestOtp(
    email: string,
    purpose: Purpose,
  ): Promise<{ message: string }> {
    const user = await this.userService.findByEmail(email);

    if (!user) {
      return { message: 'If this email is registered, an OTP will be sent.' };
    }

    if (purpose === Purpose.EMAIL_VERIFICATION && user.isVerified) {
      return { message: 'Email already verified.' };
    }

    const code = await this.otpService.create(user.id, purpose);
    await this.emailService.queueOtp(email, code, purpose);

    return { message: 'If this email is registered, an OTP will be sent.' };
  }

  @Transactional()
  async verifyEmail(
    email: string,
    code: string,
  ): Promise<{ user: User; accessToken: string; refreshToken: string }> {
    const user = await this.userService.findByEmail(email);
    if (!user)
      throw new UnauthorizedException({
        code: ErrorCode.INVALID_EMAIL,
        message: 'Invalid email',
      });

    await this.otpService.verify(user.id, code, Purpose.EMAIL_VERIFICATION);

    const updatedUser = await this.userService.markEmailVerified(user.id);

    const accessToken = await this.tokenService.generateAccessToken(
      updatedUser.id,
      updatedUser.role,
    );
    const refreshToken = await this.tokenService.generateRefreshToken(
      updatedUser.id,
    );

    this.logger.log(`User ${updatedUser.id} verified their account`);

    return { user: updatedUser, accessToken, refreshToken };
  }

  async resetPassword(
    email: string,
    code: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const user = await this.userService.findByEmail(email);

    if (!user)
      throw new UnauthorizedException({
        code: ErrorCode.INVALID_EMAIL,
        message: 'Invalid email',
      });

    const passwordHash = await this.hashPassword(newPassword);
    await this.completePasswordReset(user.id, code, passwordHash);

    this.logger.log(`Password reset completed for user ${user.id}`);

    return { message: 'Password reset successfully.' };
  }

  private hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 10);
  }

  private comparePassword(plain: string, hashed: string): Promise<boolean> {
    return bcrypt.compare(plain, hashed);
  }

  @Transactional()
  private async completePasswordReset(
    userId: string,
    code: string,
    passwordHash: string,
  ): Promise<void> {
    await this.otpService.verify(userId, code, Purpose.PASSWORD_RESET);
    await this.userService.updatePasswordHash(userId, passwordHash);
  }
}
