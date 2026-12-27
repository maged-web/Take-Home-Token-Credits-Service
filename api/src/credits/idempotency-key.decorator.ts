import { BadRequestException, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';

const MAX_LENGTH = 255; // transactions.idempotency_key is varchar(255)

export const IdempotencyKey = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const { headers } = context.switchToHttp().getRequest<{ headers: IncomingHttpHeaders }>();
  const key = headers['idempotency-key'];

  if (typeof key !== 'string' || key.trim() === '') {
    throw new BadRequestException({
      statusCode: 400,
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      message: 'The Idempotency-Key header is required.',
    });
  }
  if (key.length > MAX_LENGTH) {
    throw new BadRequestException(`Idempotency-Key must be at most ${MAX_LENGTH} characters.`);
  }
  return key;
});
