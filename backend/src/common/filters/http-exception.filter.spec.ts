import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Error as MongooseError } from 'mongoose';
import { HttpExceptionFilter } from './http-exception.filter';

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: string[];
  };
}

interface MockResponse {
  status: jest.Mock<MockResponse, [number]>;
  json: jest.Mock<void, [ErrorBody]>;
}

function createMockHost(): { host: ArgumentsHost; response: MockResponse } {
  const response: MockResponse = {
    status: jest.fn<MockResponse, [number]>(),
    json: jest.fn<void, [ErrorBody]>(),
  };
  response.status.mockReturnValue(response);

  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ method: 'POST', url: '/api/test' }),
    }),
  } as unknown as ArgumentsHost;

  return { host, response };
}

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  let loggerErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('preserves status and passes through string message for HttpException', () => {
    const { host, response } = createMockHost();
    const exception = new HttpException('Custom error message', HttpStatus.BAD_REQUEST);

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(response.json).toHaveBeenCalledWith({
      error: {
        code: 'BAD_REQUEST',
        message: 'Custom error message',
      },
    });
  });

  it('formats ValidationPipe BadRequestException arrays with VALIDATION_ERROR, joined message, and details', () => {
    const { host, response } = createMockHost();
    const messages = [
      'email must be an email',
      'password must be longer than or equal to 8 characters',
    ];
    const exception = new BadRequestException({
      statusCode: 400,
      message: messages,
      error: 'Bad Request',
    });

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(response.json).toHaveBeenCalledWith({
      error: {
        code: 'VALIDATION_ERROR',
        message: messages.join('; '),
        details: messages,
      },
    });
  });

  it.each([
    [new UnauthorizedException('Invalid credentials'), HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED'],
    [new ForbiddenException('Access denied'), HttpStatus.FORBIDDEN, 'FORBIDDEN'],
    [new NotFoundException('Event not found'), HttpStatus.NOT_FOUND, 'NOT_FOUND'],
    [new ConflictException('Email already exists'), HttpStatus.CONFLICT, 'CONFLICT'],
    [new BadRequestException('Invalid payload'), HttpStatus.BAD_REQUEST, 'BAD_REQUEST'],
  ])('maps %p to status %i and code %s', (exception, expectedStatus, expectedCode) => {
    const { host, response } = createMockHost();

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(expectedStatus);
    expect(response.json).toHaveBeenCalledWith({
      error: {
        code: expectedCode,
        message: exception.message,
      },
    });
  });

  it('maps Mongo duplicate key error (code 11000) to 409 CONFLICT naming the field without leaking values', () => {
    const { host, response } = createMockHost();
    const mongoDuplicateError = Object.assign(new Error('E11000 duplicate key error'), {
      code: 11000,
      keyPattern: { email: 1 },
      keyValue: { email: 'secret-user@example.com' },
    });

    filter.catch(mongoDuplicateError, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    const body = response.json.mock.calls[0][0];
    expect(body.error.code).toBe('CONFLICT');
    expect(body.error.message.toLowerCase()).toContain('email');
    expect(JSON.stringify(body)).not.toContain('secret-user@example.com');
  });

  it('falls back to keyValue field name for Mongo duplicate key error when keyPattern is absent', () => {
    const { host, response } = createMockHost();
    const mongoDuplicateError = Object.assign(new Error('E11000 duplicate key error'), {
      code: 11000,
      keyValue: { eventCode: 'EVT-999' },
    });

    filter.catch(mongoDuplicateError, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    const body = response.json.mock.calls[0][0];
    expect(body.error.code).toBe('CONFLICT');
    expect(body.error.message).toContain('eventCode');
    expect(JSON.stringify(body)).not.toContain('EVT-999');
  });

  it('maps Mongoose CastError / invalid ObjectId to 400 INVALID_ID', () => {
    const { host, response } = createMockHost();
    const castError = new MongooseError.CastError('ObjectId', 'not-an-id', '_id');

    filter.catch(castError, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    const body = response.json.mock.calls[0][0];
    expect(body.error.code).toBe('INVALID_ID');
    expect(body.error.message.length).toBeGreaterThan(0);
  });

  it('maps unknown errors to 500 INTERNAL_SERVER_ERROR without exposing stack or internal details and logs them', () => {
    const { host, response } = createMockHost();
    const internalError = new Error('Database password=super-secret failed');

    filter.catch(internalError, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    const body = response.json.mock.calls[0][0];
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(JSON.stringify(body)).not.toContain('super-secret');
    expect(JSON.stringify(body)).not.toContain('stack');
    expect(loggerErrorSpy).toHaveBeenCalled();
  });

  it('uses a custom error code when provided in an HttpException response object', () => {
    const { host, response } = createMockHost();
    const soldOut = new ConflictException({
      code: 'SOLD_OUT',
      message: 'This event is sold out',
    });

    filter.catch(soldOut, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(response.json).toHaveBeenCalledWith({
      error: {
        code: 'SOLD_OUT',
        message: 'This event is sold out',
      },
    });
  });

  it('falls back to status-based default code when HttpException response object omits or blanks code', () => {
    const { host, response } = createMockHost();
    const withoutCode = new ConflictException({ message: 'Duplicate entry' });

    filter.catch(withoutCode, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(response.json).toHaveBeenCalledWith({
      error: {
        code: 'CONFLICT',
        message: 'Duplicate entry',
      },
    });

    const { host: host2, response: response2 } = createMockHost();
    const blankCode = new BadRequestException({ code: '   ', message: 'Invalid input' });

    filter.catch(blankCode, host2);

    expect(response2.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(response2.json).toHaveBeenCalledWith({
      error: {
        code: 'BAD_REQUEST',
        message: 'Invalid input',
      },
    });
  });

  it('maps 429 ThrottlerException to TOO_MANY_REQUESTS', () => {
    const { host, response } = createMockHost();
    const throttlerError = new ThrottlerException('ThrottlerException: Too Many Requests');

    filter.catch(throttlerError, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.TOO_MANY_REQUESTS);
    expect(response.json).toHaveBeenCalledWith({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'ThrottlerException: Too Many Requests',
      },
    });
  });

  it('handles non-Error thrown values, fallback HttpException messages, and unmapped status codes (targets http-exception.filter.ts:80,151,168-169)', () => {
    const { host, response } = createMockHost();
    filter.catch('unexpected-string-failure', host);
    expect(response.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(loggerErrorSpy).toHaveBeenCalled();

    const { host: host2, response: response2 } = createMockHost();
    const unmappedHttp = new HttpException({ statusCode: 599 }, 599);
    filter.catch(unmappedHttp, host2);
    expect(response2.status).toHaveBeenCalledWith(599);
    expect(response2.json).toHaveBeenCalledWith({
      error: {
        code: 'ERROR',
        message: unmappedHttp.message,
      },
    });

    const { host: host3, response: response3 } = createMockHost();
    const serviceUnavailable = new HttpException(
      'Temporarily down',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
    filter.catch(serviceUnavailable, host3);
    expect(response3.json).toHaveBeenCalledWith({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Temporarily down',
      },
    });
  });

  it('handles Mongo 11000 without keyPattern/keyValue, plain CastError objects, and PayloadTooLargeError (targets http-exception.filter.ts:66-75,193,200-216)', () => {
    const { host, response } = createMockHost();
    filter.catch({ code: 11000 }, host);
    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(response.json).toHaveBeenCalledWith({
      error: {
        code: 'CONFLICT',
        message: 'A record with this value already exists',
      },
    });

    const { host: host2, response: response2 } = createMockHost();
    filter.catch({ name: 'CastError' }, host2);
    expect(response2.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(response2.json).toHaveBeenCalledWith({
      error: {
        code: 'INVALID_ID',
        message: 'Invalid identifier format',
      },
    });

    const { host: host3, response: response3 } = createMockHost();
    filter.catch({ type: 'entity.too.large', status: 413 }, host3);
    expect(response3.status).toHaveBeenCalledWith(HttpStatus.PAYLOAD_TOO_LARGE);
    expect(response3.json).toHaveBeenCalledWith({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the maximum allowed size',
      },
    });
  });
});
