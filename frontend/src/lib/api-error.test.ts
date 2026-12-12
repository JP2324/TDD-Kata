import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { toApiError } from './api-error';

function makeAxiosError(options: {
  status?: number;
  data?: unknown;
  code?: string;
  message?: string;
}): AxiosError {
  const headers = new AxiosHeaders();
  const config = { headers };
  const response =
    options.status !== undefined
      ? {
          status: options.status,
          statusText: 'Error',
          headers,
          config,
          data: options.data,
        }
      : undefined;

  return new AxiosError(
    options.message ?? 'Request failed',
    options.code ?? 'ERR_BAD_REQUEST',
    config,
    undefined,
    response,
  );
}

describe('toApiError', () => {
  it('maps backend 400 VALIDATION_ERROR with details array', () => {
    const err = makeAxiosError({
      status: 400,
      data: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'email must be an email; password is too short',
          details: ['email must be an email', 'password is too short'],
        },
      },
    });

    expect(toApiError(err)).toEqual({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'email must be an email; password is too short',
      details: ['email must be an email', 'password is too short'],
    });
  });

  it('maps 429 TOO_MANY_REQUESTS preserving backend message or providing fallback', () => {
    const structured = makeAxiosError({
      status: 429,
      data: {
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: 'ThrottlerException: Too Many Requests',
        },
      },
    });
    expect(toApiError(structured)).toEqual({
      status: 429,
      code: 'TOO_MANY_REQUESTS',
      message: 'ThrottlerException: Too Many Requests',
      details: [],
    });

    const plain429 = makeAxiosError({ status: 429, data: 'Too many requests' });
    expect(toApiError(plain429).code).toBe('TOO_MANY_REQUESTS');
    expect(toApiError(plain429).status).toBe(429);
  });

  it('maps network failure (no response) to NETWORK_ERROR with a friendly message', () => {
    const err = makeAxiosError({ code: 'ERR_NETWORK', message: 'Network Error' });
    const parsed = toApiError(err);

    expect(parsed.status).toBe(0);
    expect(parsed.code).toBe('NETWORK_ERROR');
    expect(parsed.message).toMatch(/unable to reach|connection/i);
    expect(parsed.details).toEqual([]);
  });

  it('maps timeout errors (ECONNABORTED) to TIMEOUT', () => {
    const err = makeAxiosError({ code: 'ECONNABORTED', message: 'timeout of 10000ms exceeded' });
    const parsed = toApiError(err);

    expect(parsed.status).toBe(0);
    expect(parsed.code).toBe('TIMEOUT');
    expect(parsed.message).toMatch(/timed out/i);
  });

  it('handles non-JSON error responses and unknown non-Axios errors without ever throwing', () => {
    const htmlErr = makeAxiosError({ status: 502, data: '<html>Bad Gateway</html>' });
    const parsedHtml = toApiError(htmlErr);
    expect(parsedHtml.status).toBe(502);
    expect(parsedHtml.code).toBe('HTTP_ERROR');

    expect(toApiError(new Error('Boom')).code).toBe('UNKNOWN_ERROR');
    expect(toApiError(null).code).toBe('UNKNOWN_ERROR');
    expect(toApiError('string-error').code).toBe('UNKNOWN_ERROR');
  });
});
