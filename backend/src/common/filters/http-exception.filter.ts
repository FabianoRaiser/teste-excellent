import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ErrorNormalizer } from '../errors/error-normalizer';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);
  private readonly normalizer = new ErrorNormalizer();

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const payload = this.normalizer.normalize(exception);

    if (!(exception instanceof Error) || payload.statusCode >= 500) {
      const detail =
        exception instanceof Error
          ? exception.stack ?? exception.message
          : String(exception);
      this.logger.error(
        `${request.method} ${request.url} -> ${payload.statusCode}`,
        detail,
      );
    } else {
      this.logger.warn(
        `${request.method} ${request.url} -> ${payload.statusCode} ${payload.message}`,
      );
    }

    response.status(payload.statusCode).json(payload);
  }
}
