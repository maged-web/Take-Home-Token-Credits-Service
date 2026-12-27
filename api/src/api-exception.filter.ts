import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';

type ErrorBody = { statusCode: number; code: string; message: string };

// Every error leaves the API in the same shape.
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const body = this.toBody(exception);
    host.switchToHttp().getResponse().status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ErrorBody {
    if (exception instanceof HttpException) {
      const response = exception.getResponse() as string | Partial<ErrorBody>;
      // Our own exceptions already carry a code.
      if (typeof response === 'object' && response.code) return response as ErrorBody;
    }

    // Nest and Express errors (bad JSON, bad UUID, unknown route, body too large).
    const statusCode = clientErrorStatus(exception);
    if (statusCode) {
      return {
        statusCode,
        code: statusCode === 404 ? 'NOT_FOUND' : 'VALIDATION_ERROR',
        message: (exception as Error).message,
      };
    }

    // Anything else is a bug or an outage: log the details, reveal none.
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    return { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error.' };
  }
}

function clientErrorStatus(exception: unknown): number | undefined {
  const status =
    exception instanceof HttpException
      ? exception.getStatus()
      : (exception as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}
