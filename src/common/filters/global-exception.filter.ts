import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '@prisma/client';

import { ErrorCode } from '../constants/error-code.constants';

type ExceptionResponse = {
  code?: unknown;
  message?: unknown;
};

type ErrorDetails = {
  statusCode: number;
  code: string;
  message: string | string[];
};

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const context = host.switchToHttp();
    const request = context.getRequest<{ method?: string; url?: string }>();
    const details = this.getErrorDetails(exception);
    const responseBody = {
      ...details,
      timestamp: new Date().toISOString(),
      ...(request.url && { path: request.url.split('?')[0] }),
    };

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (details.statusCode >= 500) {
        this.logger.error(
          `Database request failed (${exception.code}).`,
          exception.stack,
        );
      } else {
        this.logger.warn(
          `Database request failed (${exception.code}); returned ${details.statusCode}.`,
        );
      }
    } else if (details.statusCode >= 500) {
      this.logger.error(
        'Unhandled exception.',
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    httpAdapter.reply(context.getResponse(), responseBody, details.statusCode);
  }

  private getErrorDetails(exception: unknown): ErrorDetails {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      if (statusCode >= 500) {
        return {
          statusCode,
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          message: 'An unexpected error occurred.',
        };
      }

      const response = exception.getResponse();
      const responseDetails =
        typeof response === 'object' && response !== null
          ? (response as ExceptionResponse)
          : undefined;
      const responseMessage = responseDetails?.message;

      return {
        statusCode,
        code:
          typeof responseDetails?.code === 'string'
            ? responseDetails.code
            : this.getHttpErrorCode(statusCode),
        message:
          typeof response === 'string'
            ? response
            : typeof responseMessage === 'string' ||
                (Array.isArray(responseMessage) &&
                  responseMessage.every(
                    (message): message is string => typeof message === 'string',
                  ))
              ? responseMessage
              : exception.message,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.getPrismaErrorDetails(exception);
    }

    if (exception instanceof Prisma.PrismaClientInitializationError) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.DATABASE_UNAVAILABLE,
        message: 'The database is temporarily unavailable.',
      };
    }

    if (
      typeof exception === 'object' &&
      exception !== null &&
      'status' in exception &&
      exception.status === 429
    ) {
      return {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.RATE_LIMIT_EXCEEDED,
        message:
          'AI service rate limit reached. Please try again in a few seconds.',
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL_SERVER_ERROR,
      message: 'An unexpected error occurred.',
    };
  }

  private getPrismaErrorDetails(
    exception: Prisma.PrismaClientKnownRequestError,
  ): ErrorDetails {
    switch (exception.code) {
      case ErrorCode.PRISMA_P2000:
      case ErrorCode.PRISMA_P2004:
      case ErrorCode.PRISMA_P2011:
      case ErrorCode.PRISMA_P2012:
      case ErrorCode.PRISMA_P2013:
      case ErrorCode.PRISMA_P2019:
      case ErrorCode.PRISMA_P2020:
      case ErrorCode.PRISMA_P2023:
        return {
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.INVALID_DATA,
          message: 'The submitted data is invalid.',
        };
      case ErrorCode.PRISMA_P2002:
        return {
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.RESOURCE_CONFLICT,
          message: 'A record with the provided values already exists.',
        };
      case ErrorCode.PRISMA_P2003:
      case ErrorCode.PRISMA_P2014:
        return {
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.RESOURCE_CONFLICT,
          message: 'The operation conflicts with related data.',
        };
      case ErrorCode.PRISMA_P2015:
      case ErrorCode.PRISMA_P2018:
      case ErrorCode.PRISMA_P2025:
        return {
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.RESOURCE_NOT_FOUND,
          message: 'The requested record could not be found.',
        };
      case ErrorCode.PRISMA_P2034:
        return {
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.DATABASE_CONFLICT,
          message:
            'The operation conflicted with another update. Please try again.',
        };
      case ErrorCode.PRISMA_P1000:
      case ErrorCode.PRISMA_P1001:
      case ErrorCode.PRISMA_P1002:
      case ErrorCode.PRISMA_P1017:
        return {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          code: ErrorCode.DATABASE_UNAVAILABLE,
          message: 'The database is temporarily unavailable.',
        };
      default:
        return {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          message: 'An unexpected error occurred.',
        };
    }
  }

  private getHttpErrorCode(statusCode: number): string {
    if (statusCode >= 500) {
      return ErrorCode.INTERNAL_SERVER_ERROR;
    }
    if (statusCode === 401) {
      return ErrorCode.UNAUTHORIZED;
    }
    if (statusCode === 403) {
      return ErrorCode.FORBIDDEN;
    }
    if (statusCode === 404) {
      return ErrorCode.RESOURCE_NOT_FOUND;
    }
    if (statusCode === 409) {
      return ErrorCode.RESOURCE_CONFLICT;
    }
    if (statusCode === 503) {
      return ErrorCode.DATABASE_UNAVAILABLE;
    }
    return ErrorCode.INVALID_DATA;
  }
}
