import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ErrorCode } from 'src/common/constants/error-code.constants';

export type CreatedAtCursor = {
  id: string;
  createdAt: Date;
};

export type UpdatedAtCursor = {
  id: string;
  updatedAt: Date;
};

function decodeTimestampCursor(
  cursor: string | undefined,
  timestampField: 'createdAt' | 'updatedAt',
): { id: string; timestamp: Date } | undefined {
  if (!cursor) {
    return undefined;
  }

  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf-8'),
    );

    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error('Malformed cursor payload');
    }

    const payload = parsed as Record<string, unknown>;
    if (
      typeof payload.id !== 'string' ||
      typeof payload[timestampField] !== 'string' ||
      !isUUID(payload.id)
    ) {
      throw new Error('Malformed cursor payload');
    }

    const timestamp = new Date(payload[timestampField]);
    if (Number.isNaN(timestamp.getTime())) {
      throw new Error('Invalid cursor date');
    }

    return { id: payload.id, timestamp };
  } catch {
    throw new BadRequestException({
      code: ErrorCode.INVALID_CURSOR,
      message: 'Invalid cursor.',
    });
  }
}

function encodeTimestampCursor(
  id: string,
  timestamp: Date,
  timestampField: 'createdAt' | 'updatedAt',
): string {
  return Buffer.from(
    JSON.stringify({
      id,
      [timestampField]: timestamp.toISOString(),
    }),
  ).toString('base64url');
}

export function decodeCreatedAtCursor(
  cursor?: string,
): CreatedAtCursor | undefined {
  const parsed = decodeTimestampCursor(cursor, 'createdAt');
  return parsed && { id: parsed.id, createdAt: parsed.timestamp };
}

export function encodeCreatedAtCursor(
  cursor: Pick<CreatedAtCursor, 'id' | 'createdAt'>,
): string {
  return encodeTimestampCursor(cursor.id, cursor.createdAt, 'createdAt');
}

export function decodeUpdatedAtCursor(
  cursor?: string,
): UpdatedAtCursor | undefined {
  const parsed = decodeTimestampCursor(cursor, 'updatedAt');
  return parsed && { id: parsed.id, updatedAt: parsed.timestamp };
}

export function encodeUpdatedAtCursor(
  cursor: Pick<UpdatedAtCursor, 'id' | 'updatedAt'>,
): string {
  return encodeTimestampCursor(cursor.id, cursor.updatedAt, 'updatedAt');
}
