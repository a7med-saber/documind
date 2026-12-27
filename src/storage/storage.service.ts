import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import * as Minio from 'minio';
import type { DeleteObjectJobData } from './storage.processor';

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: Minio.Client;
  private readonly presignedClient: Minio.Client;
  private readonly bucket: string;

  constructor(
    @InjectQueue('storage')
    private readonly storageQueue: Queue<DeleteObjectJobData>,
    config: ConfigService,
  ) {
    this.bucket = config.get<string>('MINIO_BUCKET') ?? 'documents';
    const endPoint = config.get<string>('MINIO_ENDPOINT') ?? 'localhost';
    const port = Number(config.get<string>('MINIO_PORT') ?? 9000);
    const useSSL = config.get<string>('MINIO_USE_SSL') === 'true';
    const accessKey = config.getOrThrow<string>('MINIO_ROOT_USER');
    const secretKey = config.getOrThrow<string>('MINIO_ROOT_PASSWORD');

    this.client = new Minio.Client({
      endPoint,
      port,
      useSSL,
      accessKey,
      secretKey,
      region: 'us-east-1',
    });

    this.presignedClient = new Minio.Client({
      endPoint: config.get<string>('MINIO_PUBLIC_ENDPOINT') ?? endPoint,
      port: Number(config.get<string>('MINIO_PUBLIC_PORT') ?? port),
      useSSL:
        config.get<string>('MINIO_PUBLIC_USE_SSL') === undefined
          ? useSSL
          : config.get<string>('MINIO_PUBLIC_USE_SSL') === 'true',
      accessKey,
      secretKey,
      region: 'us-east-1',
    });
  }

  async onModuleInit() {
    const exists = await this.client.bucketExists(this.bucket);

    if (!exists) {
      await this.client.makeBucket(this.bucket, 'us-east-1');
      this.logger.log(`Created object storage bucket "${this.bucket}"`);
    }

    const webhookArn = 'arn:minio:sqs::documind:webhook';
    const config = new Minio.NotificationConfig();
    const queue = new Minio.QueueConfig(webhookArn);
    queue.addEvent(Minio.ObjectCreatedAll);
    config.add(queue);

    await this.client.setBucketNotification(this.bucket, config);
  }

  queueDelete(storageKey: string) {
    return this.storageQueue.add(
      'delete-object',
      { storageKey },
      { jobId: `delete:${storageKey}` },
    );
  }

  queueDeleteMany(storageKeys: string[]) {
    if (!storageKeys.length) {
      return Promise.resolve([]);
    }

    return this.storageQueue.addBulk(
      storageKeys.map((storageKey) => ({
        name: 'delete-object',
        data: { storageKey },
        opts: { jobId: `delete:${storageKey}` },
      })),
    );
  }

  async getObject(storageKey: string): Promise<Buffer> {
    const stream = await this.client.getObject(this.bucket, storageKey);
    return this.streamToBuffer(stream);
  }

  async getPartialObject(
    storageKey: string,
    length: number,
    offset = 0,
  ): Promise<Buffer> {
    const stream = await this.client.getPartialObject(
      this.bucket,
      storageKey,
      offset,
      length,
    );
    return this.streamToBuffer(stream);
  }

  async putObject(
    storageKey: string,
    data: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.client.putObject(this.bucket, storageKey, data, data.length, {
      'Content-Type': contentType,
    });
  }

  async getMetadata(storageKey: string) {
    const stat = await this.client.statObject(this.bucket, storageKey);

    return {
      size: stat.size,
      mimeType:
        typeof stat.metaData?.['content-type'] === 'string'
          ? stat.metaData['content-type']
          : undefined,
      etag: stat.etag,
      lastModified: stat.lastModified,
    };
  }

  getPresignedGetUrl(storageKey: string, expires = 600) {
    return this.presignedClient.presignedGetObject(
      this.bucket,
      storageKey,
      expires,
    );
  }

  async getPresignedPostPolicy(
    storageKey: string,
    mimeType: string,
    expiresInSeconds = 6000,
  ) {
    const policy = this.client.newPostPolicy();

    policy.setBucket(this.bucket);
    policy.setKey(storageKey);

    policy.setExpires(new Date(Date.now() + expiresInSeconds * 1000));

    policy.setContentType(mimeType);

    policy.setContentLengthRange(1, 50 * 1024 * 1024);

    const formData = await this.presignedClient.presignedPostPolicy(policy);

    return {
      url: formData.postURL,
      fields: formData.formData,
    };
  }

  deleteObject(storageKey: string): Promise<void> {
    return this.client.removeObject(this.bucket, storageKey);
  }

  private streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
    const chunks: Buffer[] = [];

    return new Promise((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', reject);
    });
  }
}
