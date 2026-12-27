import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

// Up to 200 characters (code points, as varchar counts them), excluding NUL and
// lone surrogates: Postgres cannot store either one unchanged.
const DESCRIPTION = /^[^\0\p{Surrogate}]{0,200}$/u;

export class ApplyTokensDto {
  // No implicit conversion: "10" is not a number.
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amount: number;

  // Normalized before comparison, so a retry matches its original.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  @IsString()
  @Matches(DESCRIPTION, { message: 'description must be at most 200 valid characters' })
  description?: string | null;
}
