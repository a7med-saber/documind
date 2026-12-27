import { Module } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { UserRepository } from './user.repository';
import { CreditScheduler } from './credit.scheduler';
import { StorageModule } from 'src/storage/storage.module';

@Module({
  imports: [StorageModule],
  providers: [UserService, UserRepository, CreditScheduler],
  controllers: [UserController],
  exports: [UserService],
})
export class UserModule {}
