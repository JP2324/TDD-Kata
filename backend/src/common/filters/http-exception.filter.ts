import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { Error as MongooseError } from 'mongoose';

interface ErrorPayload {
  error: {
    code: string;
    message: string;
    details?: string[];
  };
}

interface MongoDuplicateKeyError {
  code: number;
  keyPattern?: Record<string, unknown>;
  keyValue?: Record<string, unknown>;
}

/**
 * Global exception filter that normalizes all HTTP, validation, Mongoose,
 * and unexpected errors into a consistent `{ error: { code, message } }` shape.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof HttpException) {
      this.handleHttpException(exception, response);
      return;
    }

    if (this.isMongoDuplicateKeyError(exception)) {
      const field = this.extractDuplicateField(exception);
      const body: ErrorPayload = {
        error: {
          code: 'CONFLICT',
          message: `A record with this ${field} already exists`,
        },
      };
      response.status(HttpStatus.CONFLICT).json(body);
      return;
    }

    if (this.isCastError(exception)) {
      const body: ErrorPayload = {
        error: {
          code: 'INVALID_ID',
          message: 'Invalid identifier format',
        },
      };
      response.status(HttpStatus.BAD_REQUEST).json(body);
      return;
    }

    if (this.isPayloadTooLargeError(exception)) {
      const body: ErrorPayload = {
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload exceeds the maximum allowed size',
        },
      };
      response.status(HttpStatus.PAYLOAD_TOO_LARGE).json(body);
      return;
    }

    if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
    } else {
      this.logger.error(`Unexpected non-Error exception: ${String(exception)}`);
    }

    const body: ErrorPayload = {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected internal server error occurred',
      },
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }

  private handleHttpException(exception: HttpException, response: Response): void {
    const status = exception.getStatus();
    const exceptionResponse = exception.getResponse();

    if (
      status === Number(HttpStatus.BAD_REQUEST) &&
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null &&
      'message' in exceptionResponse &&
      Array.isArray(exceptionResponse.message)
    ) {
      const details = exceptionResponse.message.map((item) => String(item));
      const body: ErrorPayload = {
        error: {
          code: 'VALIDATION_ERROR',
          message: details.join('; '),
          details,
        },
      };
      response.status(status).json(body);
      return;
    }

    const message = this.extractHttpMessage(exception, exceptionResponse);
    const customCode = this.extractCustomCode(exceptionResponse);
    const body: ErrorPayload = {
      error: {
        code: customCode ?? this.mapStatusToCode(status),
        message,
      },
    };
    response.status(status).json(body);
  }

  private extractCustomCode(exceptionResponse: string | object): string | undefined {
    if (
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null &&
      'code' in exceptionResponse &&
      typeof exceptionResponse.code === 'string'
    ) {
      const trimmed = exceptionResponse.code.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    return undefined;
  }

  private extractHttpMessage(exception: HttpException, exceptionResponse: string | object): string {
    if (typeof exceptionResponse === 'string') {
      return exceptionResponse;
    }
    if (
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null &&
      'message' in exceptionResponse &&
      typeof exceptionResponse.message === 'string'
    ) {
      return exceptionResponse.message;
    }
    return exception.message;
  }

  private mapStatusToCode(status: number): string {
    switch (status) {
      case Number(HttpStatus.BAD_REQUEST):
        return 'BAD_REQUEST';
      case Number(HttpStatus.UNAUTHORIZED):
        return 'UNAUTHORIZED';
      case Number(HttpStatus.FORBIDDEN):
        return 'FORBIDDEN';
      case Number(HttpStatus.NOT_FOUND):
        return 'NOT_FOUND';
      case Number(HttpStatus.CONFLICT):
        return 'CONFLICT';
      case Number(HttpStatus.TOO_MANY_REQUESTS):
        return 'TOO_MANY_REQUESTS';
      default:
        return HttpStatus[status] ?? 'ERROR';
    }
  }

  private isMongoDuplicateKeyError(exception: unknown): exception is MongoDuplicateKeyError {
    return (
      typeof exception === 'object' &&
      exception !== null &&
      'code' in exception &&
      exception.code === 11000
    );
  }

  private extractDuplicateField(error: MongoDuplicateKeyError): string {
    const patternKeys = error.keyPattern ? Object.keys(error.keyPattern) : [];
    if (patternKeys.length > 0) {
      return patternKeys[0];
    }

    const valueKeys = error.keyValue ? Object.keys(error.keyValue) : [];
    if (valueKeys.length > 0) {
      return valueKeys[0];
    }

    return 'value';
  }

  private isCastError(exception: unknown): boolean {
    if (exception instanceof MongooseError.CastError) {
      return true;
    }
    return (
      typeof exception === 'object' &&
      exception !== null &&
      'name' in exception &&
      exception.name === 'CastError'
    );
  }

  private isPayloadTooLargeError(exception: unknown): boolean {
    if (typeof exception !== 'object' || exception === null) {
      return false;
    }
    const hasEntityTooLargeType = 'type' in exception && exception.type === 'entity.too.large';
    const has413Status =
      'status' in exception && exception.status === Number(HttpStatus.PAYLOAD_TOO_LARGE);
    return hasEntityTooLargeType || has413Status;
  }
}
