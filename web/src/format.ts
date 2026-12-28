const number = new Intl.NumberFormat('en-US');
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export const formatNumber = (value: number) => number.format(value);
export const tokenWord = (value: number) => (value === 1 ? 'token' : 'tokens');
export const formatTokens = (value: number) => `${formatNumber(value)} ${tokenWord(value)}`;
export const formatDate = (iso: string) => date.format(new Date(iso));

// BigInt keeps every digit; Number would round a total beyond the safe range.
const signed = new Intl.NumberFormat('en-US', { signDisplay: 'exceptZero' });
export const formatDecimal = (text: string) => number.format(BigInt(text));
export const formatDifference = (text: string) => signed.format(BigInt(text));
