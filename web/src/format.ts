const number = new Intl.NumberFormat('en-US');
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export const formatNumber = (value: number) => number.format(value);
export const tokenWord = (value: number) => (value === 1 ? 'token' : 'tokens');
export const formatTokens = (value: number) => `${formatNumber(value)} ${tokenWord(value)}`;
export const formatDate = (iso: string) => date.format(new Date(iso));
