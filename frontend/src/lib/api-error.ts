import { isAxiosError } from 'axios';
import type { ApiError, ApiErrorBody } from '../types';

function isApiErrorBody(data: unknown): data is ApiErrorBody {
  return (
    typeof data === 'object' &&
    data !== null &&
    'error' in data &&
    typeof (data as { error?: unknown }).error === 'object' &&
    (data as { error?: unknown }).error !== null &&
    typeof (data as ApiErrorBody).error.code === 'string' &&
    typeof (data as ApiErrorBody).error.message === 'string'
  );
}

/**
 * Normalizes any Axios, backend, network, timeout, or unexpected error into a
 * structured `ApiError` object without ever throwing.
 */
export function toApiError(error: unknown): ApiError {
  if (isAxiosError(error)) {
    const response = error.response;

    if (!response) {
      if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        return {
          status: 0,
          code: 'TIMEOUT',
          message: 'The request timed out. Please try again.',
          details: [],
        };
      }

      return {
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Unable to reach the server. Please check your connection and try again.',
        details: [],
      };
    }

    const status = response.status;
    if (isApiErrorBody(response.data)) {
      const rawDetails = response.data.error.details;
      return {
        status,
        code: response.data.error.code,
        message: response.data.error.message,
        details: Array.isArray(rawDetails) ? rawDetails.map(String) : [],
      };
    }

    if (status === 429) {
      return {
        status,
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many requests. Please wait a moment and try again.',
        details: [],
      };
    }

    return {
      status,
      code: 'HTTP_ERROR',
      message: `Request failed with status ${status}. Please try again.`,
      details: [],
    };
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return {
      status: 0,
      code: 'UNKNOWN_ERROR',
      message: error.message,
      details: [],
    };
  }

  return {
    status: 0,
    code: 'UNKNOWN_ERROR',
    message: 'An unexpected error occurred. Please try again.',
    details: [],
  };
}
