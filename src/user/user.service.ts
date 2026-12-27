import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { ErrorCode } from 'src/common/constants/error-code.constants';
import { StorageService } from 'src/storage/storage.service';
import { UserRepository } from './user.repository';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    private readonly userRepository: UserRepository,
    private readonly storageService: StorageService,
  ) {}

  async create(data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
  }) {
    try {
      return await this.userRepository.create(data);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === ErrorCode.PRISMA_P2002
      ) {
        throw new ConflictException({
          code: ErrorCode.EMAIL_ALREADY_EXISTS,
          message:
            'An account with this email already exists. If it is not verified, request an OTP.',
        });
      }

      throw error;
    }
  }

  async getById(id: string) {
    const user = await this.userRepository.findById(id);
    if (!user) {
      throw new NotFoundException({
        code: ErrorCode.USER_NOT_FOUND,
        message: 'User not found',
      });
    }
    return user;
  }

  findByEmail(email: string) {
    return this.userRepository.findByEmail(email);
  }

  markEmailVerified(userId: string) {
    return this.userRepository.updateById(userId, { isVerified: true });
  }

  updatePasswordHash(userId: string, passwordHash: string) {
    return this.userRepository.updateById(userId, { password: passwordHash });
  }

  update(
    id: string,
    data: {
      firstName?: string;
      lastName?: string;
      stripeCustomerId?: string;
      credits?: number;
      creditsResetAt?: Date;
    },
  ) {
    return this.userRepository.updateById(id, data);
  }

  consumeCredits(userId: string, amount: number) {
    return this.adjustCreditsOrThrow(userId, -amount);
  }

  async changePassword(
    id: string,
    data: {
      currentPassword: string;
      newPassword: string;
    },
  ) {
    const { currentPassword, newPassword } = data;
    const user = await this.userRepository.findById(id);
    if (!user) {
      throw new NotFoundException({
        code: ErrorCode.USER_NOT_FOUND,
        message: 'User not found',
      });
    }

    const passwordMatches = await bcrypt.compare(
      currentPassword,
      user.password,
    );
    if (!passwordMatches) {
      throw new UnauthorizedException({
        code: ErrorCode.INCORRECT_PASSWORD,
        message: 'Current password is incorrect',
      });
    }

    const password = await bcrypt.hash(newPassword, 10);
    await this.userRepository.updateById(id, { password });
    this.logger.log(`Password changed for user ${id}`);
  }

  async changeRole(userId: string, newRole: UserRole) {
    const change = await this.userRepository.changeRoleSafely(userId, newRole);

    if (change.status === 'not-found') {
      throw new NotFoundException({
        code: ErrorCode.USER_NOT_FOUND,
        message: 'User not found',
      });
    }

    if (change.status === 'unchanged') {
      throw new BadRequestException({
        code: ErrorCode.USER_ROLE_ALREADY_ASSIGNED,
        message: `The user already has the ${newRole} role.`,
      });
    }

    if (change.status === 'last-admin') {
      throw new ConflictException({
        code: ErrorCode.LAST_ADMIN_CANNOT_BE_DEMOTED,
        message: 'The last remaining admin cannot be demoted.',
      });
    }

    return { before: change.before, after: change.after };
  }

  async delete(id: string) {
    const deletedUser = await this.userRepository.deleteById(id);
    const storageKeys = deletedUser.collections.flatMap((collection) =>
      collection.documents.map((doc) => doc.storageKey),
    );

    await this.storageService.queueDeleteMany(storageKeys);
    this.logger.log(`Account deleted for user ${id}`);

    return deletedUser;
  }

  async getDashboardOverview(userId: string) {
    const user = await this.getById(userId);

    return {
      id: user.id,
      name: `${user.firstName} ${user.lastName}`,
      email: user.email,
      credits: user.credits,
    };
  }

  getGlobalStats() {
    return this.userRepository.getGlobalStats();
  }

  async listForAdmin(page: number, limit: number) {
    const { items, total } = await this.userRepository.findManyForAdmin(
      page,
      limit,
    );
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  setCredits(userId: string, newCredits: number) {
    return this.userRepository.updateById(userId, { credits: newCredits });
  }

  async adjustCredits(userId: string, amount: number) {
    const { credits: after } = await this.adjustCreditsOrThrow(userId, amount);

    const before = after - amount;

    return { before, after };
  }

  private async adjustCreditsOrThrow(userId: string, amount: number) {
    const result = await this.userRepository.adjustCredits(userId, amount);
    if (result.status === 'not-found') {
      throw new NotFoundException({
        code: ErrorCode.USER_NOT_FOUND,
        message: 'User not found',
      });
    }
    if (result.status === 'insufficient-credits') {
      throw new BadRequestException({
        code: ErrorCode.INSUFFICIENT_CREDITS,
        message: 'There are not enough credits to complete this operation.',
      });
    }
    return { credits: result.credits };
  }
}
