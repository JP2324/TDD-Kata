import { HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { Connection, ConnectionStates } from 'mongoose';
import { HealthController } from './health.controller';

function createMockResponse(): { res: Response; status: jest.Mock<unknown, [number]> } {
  const status = jest.fn<unknown, [number]>();
  const res = { status } as unknown as Response;
  return { res, status };
}

describe('HealthController', () => {
  it('returns { status: "ok", database: "up" } when MongoDB connection readyState is 1', () => {
    const connection = { readyState: ConnectionStates.connected } as unknown as Connection;
    const controller = new HealthController(connection);
    const { res, status } = createMockResponse();

    const body = controller.check(res);

    expect(body).toEqual({ status: 'ok', database: 'up' });
    expect(status).not.toHaveBeenCalled();
  });

  it.each([
    ['disconnected', ConnectionStates.disconnected],
    ['connecting', ConnectionStates.connecting],
    ['disconnecting', ConnectionStates.disconnecting],
  ])(
    'sets HTTP 503 and returns { status: "error", database: "down" } when connection is %s',
    (_label, readyState) => {
      const connection = { readyState } as unknown as Connection;
      const controller = new HealthController(connection);
      const { res, status } = createMockResponse();

      const body = controller.check(res);

      expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
      expect(body).toEqual({ status: 'error', database: 'down' });
    },
  );
});
