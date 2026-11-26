import {
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();
  const warning = jest
    .spyOn(Logger.prototype, 'warn')
    .mockImplementation(() => undefined);

  afterAll(() => {
    warning.mockRestore();
  });

  function createHost() {
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const request = { method: 'POST', url: '/api/v1/admin/attributes' };
    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    };
    return { response, host: host as never };
  }

  it('returns class-validator field messages in the standard error envelope', () => {
    const { response, host } = createHost();
    const errors = [
      'code must match the required format',
      'attributeType must be a valid enum value',
    ];

    filter.catch(
      new BadRequestException({
        statusCode: 400,
        message: errors,
        error: 'Bad Request',
      }),
      host,
    );

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      message: 'Request validation failed',
      errors,
    });
  });

  it('preserves useful service conflict messages', () => {
    const { response, host } = createHost();
    const message = 'An attribute with this code or name already exists';

    filter.catch(new ConflictException(message), host);

    expect(response.status).toHaveBeenCalledWith(409);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      message,
      errors: [message],
    });
  });
});
