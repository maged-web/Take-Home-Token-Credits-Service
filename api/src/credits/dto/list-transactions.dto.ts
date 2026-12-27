import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min, ValidateBy } from 'class-validator';

const MAX_BIGINT = 9223372036854775807n;

// A transaction id. Kept as a string because it can exceed the safe integer range.
function isCursor(value: unknown): boolean {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= MAX_BIGINT;
}

export class ListTransactionsDto {
  @IsOptional()
  @ValidateBy({
    name: 'isCursor',
    validator: { validate: isCursor, defaultMessage: () => 'before must be a transaction id' },
  })
  before?: string;

  // Only plain digits become a number; anything else stays a string and fails IsInt.
  @Transform(({ value }) => (/^\d+$/.test(value) ? Number(value) : value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}
