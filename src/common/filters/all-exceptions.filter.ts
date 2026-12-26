import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { Request, Response } from 'express';

interface ErrorBody {
  statusCode: number;
  message: string | string[];
  error: string;
  path: string;
  timestamp: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') return;

    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Ocurrió un error inesperado. Intenta nuevamente.';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
        error = exception.name;
      } else {
        const body = res as { message?: string | string[]; error?: string };
        message = body.message ?? exception.message;
        error = body.error ?? exception.name;
      }
    } else if (exception instanceof QueryFailedError) {
      status = HttpStatus.CONFLICT;
      error = 'Conflicto';
      const driver = (exception as QueryFailedError & {
        driverError?: { code?: string; detail?: string };
      }).driverError;
      const code = driver?.code ?? (exception as { code?: string }).code;
      if (code === '23505') {
        message = 'Ya existe un registro con esos datos únicos (por ejemplo CI o correo).';
      } else if (code === '23503') {
        message = 'El registro está relacionado con otros datos y no se puede completar la operación.';
      } else {
        message = 'No se pudo guardar por un conflicto en la base de datos.';
      }
      this.logger.warn(
        `QueryFailed ${code ?? ''}: ${driver?.detail ?? exception.message}`,
      );
    } else {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    if (response.headersSent) return;

    const body: ErrorBody = {
      statusCode: status,
      message,
      error,
      path: request.url,
      timestamp: new Date().toISOString(),
    };
    response.status(status).json(body);
  }
}
