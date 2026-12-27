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

import { CollectionService } from './collection.service';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { CreateCollectionDto } from './dto/create-collection.dto';
import { GetCollectionsQueryDto } from './dto/get-collections-query.dto';
import { UpdateCollectionDto } from './dto/update-collection.dto';

@Controller('collections')
export class CollectionController {
  constructor(private readonly collectionService: CollectionService) {}

  @Post()
  create(@Body() dto: CreateCollectionDto, @CurrentUser('id') userId: string) {
    return this.collectionService.create(userId, dto.name);
  }

  @Get()
  list(
    @CurrentUser('id') userId: string,
    @Query() query: GetCollectionsQueryDto,
  ) {
    return this.collectionService.listForUser({
      userId,
      ...query,
    });
  }

  @Get(':id')
  getById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.collectionService.getById(id, userId);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCollectionDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.collectionService.update({
      userId,
      collectionId: id,
      ...dto,
    });
  }

  @Delete(':id')
  delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.collectionService.delete(id, userId);
  }
}
