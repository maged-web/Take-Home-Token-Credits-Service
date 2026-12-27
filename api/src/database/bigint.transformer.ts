import type { ValueTransformer } from 'typeorm';

// pg returns bigint as a string. Every bigint column we read as a number is
// CHECK-limited to the safe integer range, so anything outside it is a bug.
export const bigintTransformer = {
  to: (value: number) => value,
  from(value: string | null): number | null {
    if (value === null) return null;
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed)) {
      throw new Error(`Value ${value} is not a safe integer`);
    }
    return parsed;
  },
} satisfies ValueTransformer;
