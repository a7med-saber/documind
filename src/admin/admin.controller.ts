import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AdminService } from './admin.service';
import { ChangeUserCreditsDto } from './dto/change-user-credits.dto';
import { ChangeUserPlanDto } from './dto/change-user-plan.dto';
import { ChangeUserRoleDto } from './dto/change-user-role.dto';

@Controller('admin')
@Roles(UserRole.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('stats')
  getDashboard() {
    return this.adminService.getDashboardStats();
  }

  @Get('users')
  getUsers(@Query('page') page: number, @Query('limit') limit: number) {
    return this.adminService.getUsers(page, limit);
  }

  @Get('users/:id')
  getUserDetails(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.getUserDetails(id);
  }

  @Patch('users/:id/role')
  changeUserRole(
    @CurrentUser('id') adminId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ChangeUserRoleDto,
  ) {
    return this.adminService.changeUserRole(adminId, id, body.role);
  }

  @Patch('users/:id/plan')
  changeUserPlan(
    @CurrentUser('id') adminId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ChangeUserPlanDto,
  ) {
    return this.adminService.changeUserPlan(adminId, id, body.plan);
  }

  @Post('users/:id/credits')
  changeUserCredits(
    @CurrentUser('id') adminId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ChangeUserCreditsDto,
  ) {
    return this.adminService.changeUserCredits(adminId, id, body.amount);
  }

  @Get('documents')
  getDocuments(@Query('page') page: number, @Query('limit') limit: number) {
    return this.adminService.getDocuments(page, limit);
  }

  @Get('documents/:id')
  getDocumentDetails(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.getDocumentDetails(id);
  }

  @Delete('documents/:id')
  deleteDocument(
    @CurrentUser('id') adminId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.adminService.deleteDocument(adminId, id);
  }

  @Get('subscriptions')
  getSubscriptions(@Query('page') page: number, @Query('limit') limit: number) {
    return this.adminService.getSubscriptions(page, limit);
  }
}
