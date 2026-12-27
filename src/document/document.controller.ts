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
import { Throttle } from '@nestjs/throttler';

import { DocumentService } from './document.service';

import { CurrentUser } from 'src/auth/current-user.decorator';
import { CreateUploadUrlDto } from './dto/create-upload-url.dto';
import { GetDocumentsQueryDto } from './dto/get-documents-query.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';

@Controller()
export class DocumentController {
  constructor(private readonly documentService: DocumentService) {}

  @Get('documents')
  getDocuments(
    @CurrentUser('id') userId: string,
    @Query() query: GetDocumentsQueryDto,
  ) {
    return this.documentService.listForUser({
      userId,
      ...query,
    });
  }

  @Post('collections/:collectionId/documents/upload-url')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createUploadUrl(
    @Param('collectionId', ParseUUIDPipe) collectionId: string,
    @Body() dto: CreateUploadUrlDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.documentService.createUploadUrl({
      ...dto,
      collectionId,
      userId,
    });
  }

  @Get('documents/:id')
  getById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.documentService.getById(id, userId);
  }

  @Patch('documents/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.documentService.update({
      userId,
      documentId: id,
      name: dto.name,
    });
  }

  @Delete('documents/:id')
  delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.documentService.delete(id, userId);
  }

  @Get('documents/:id/download-url')
  createDownloadUrl(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.documentService.createDownloadUrl(id, userId);
  }

  @Post('documents/:id/retry')
  retryProcessing(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.documentService.retryProcessing(id, userId);
  }
}
