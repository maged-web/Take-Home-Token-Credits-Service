import { BadRequestException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { ApiExceptionFilter } from './api-exception.filter.js';

// Shared by main.ts and the HTTP tests, so tests run the real configuration.
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      exceptionFactory: (errors) =>
        new BadRequestException(
          errors.flatMap((error) => Object.values(error.constraints ?? {})).join('; '),
        ),
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
}
