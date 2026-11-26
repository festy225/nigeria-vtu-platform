import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionResponse = exception instanceof HttpException ? exception.getResponse() : undefined;
    const responseMessage =
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null &&
      'message' in exceptionResponse
        ? exceptionResponse.message
        : undefined;
    const errors = Array.isArray(responseMessage)
      ? responseMessage.filter(
          (item): item is string => typeof item === 'string',
        )
      : typeof responseMessage === 'string'
        ? [responseMessage]
        : undefined;
    const message =
      typeof exceptionResponse === 'string'
        ? exceptionResponse
        : Array.isArray(responseMessage)
          ? 'Request validation failed'
          : typeof responseMessage === 'string'
            ? responseMessage
            : 'An unexpected error occurred';

    if (
      process.env.NODE_ENV === 'development' &&
      status === HttpStatus.BAD_REQUEST &&
      request.method === 'POST' &&
      /^\/api\/v1\/admin\/marketplace\/categories\/[^/]+\/attributes$/.test(
        request.path,
      )
    ) {
      this.logger.warn(
        JSON.stringify({
          diagnostic: 'marketplace_attribute_create_validation',
          errors,
          fields: summarizeAttributeCreateBody(request.body),
        }),
      );
    }

    if (status >= 500) this.logger.error(`${request.method} ${request.url}`, exception);
    else this.logger.warn(`${request.method} ${request.url} ${status}`);

    response.status(status).json({
      success: false,
      message,
      ...(errors?.length ? { errors } : {}),
    });
  }
}

function summarizeAttributeCreateBody(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { bodyType: body === null ? 'null' : typeof body };
  }

  const input = body as Record<string, unknown>;
  const fields = [
    'code',
    'name',
    'description',
    'attributeType',
    'required',
    'variantDefining',
    'sortOrder',
  ] as const;

  return Object.fromEntries(
    fields.map((field) => {
      const value = input[field];
      if (typeof value === 'string') {
        const summary: Record<string, unknown> = {
          type: 'string',
          length: value.length,
        };
        if (field === 'code') {
          summary.matchesCodePattern =
            value.length <= 120 &&
            /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value);
        } else if (field === 'name') {
          summary.trimmedEmpty = value.trim().length === 0;
        } else if (field === 'description') {
          summary.withinMaxLength = value.length <= 2000;
        } else if (field === 'attributeType') {
          summary.safeEnumCandidate =
            value.length <= 32 && /^[a-zA-Z_]+$/.test(value)
              ? value
              : '[redacted]';
        } else if (field === 'sortOrder') {
          summary.integerString = /^-?\d+$/.test(value);
        }
        return [field, summary];
      }

      if (typeof value === 'number') {
        return [
          field,
          { type: 'number', value: Number.isFinite(value) ? value : '[non-finite]' },
        ];
      }
      if (typeof value === 'boolean' || value === null) {
        return [field, { type: value === null ? 'null' : typeof value, value }];
      }
      return [field, { type: typeof value }];
    }),
  );
}
