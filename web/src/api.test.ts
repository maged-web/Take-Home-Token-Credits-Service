import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiError, request, UnknownOutcomeError } from './api.ts';

const routes: Record<string, [status: number, body: string]> = {
  '/ok': [200, '{"value":1}'],
  '/insufficient': [422, '{"statusCode":422,"code":"INSUFFICIENT_BALANCE","message":"No."}'],
  '/json-500': [500, '{"statusCode":500,"code":"INTERNAL_ERROR","message":"Oops."}'],
  '/empty-500': [500, ''],
  '/html-502': [502, '<html>Bad gateway</html>'],
  '/text-404': [404, 'Not found'],
  '/foreign-400': [400, '{"error":"nope"}'],
  '/cut-off-200': [200, '{"value":'],
};

const server = createServer((req, res) => {
  if (req.url === '/silent') return;
  if (req.url === '/stalled-body') {
    // Headers and part of the body arrive; the rest never does.
    res.writeHead(200, { 'content-type': 'application/json' });
    res.write('{"value":');
    return;
  }
  const [status, body] = routes[req.url!];
  res.writeHead(status).end(body);
});

let base: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe('request', () => {
  it('returns the status and parsed body', async () => {
    await expect(request(`${base}/ok`)).resolves.toEqual({ status: 200, data: { value: 1 } });
  });

  it('throws ApiError for a 4xx the API described', async () => {
    const failure = request(`${base}/insufficient`);

    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ status: 422, code: 'INSUFFICIENT_BALANCE' });
  });

  it.each(Object.keys(routes).filter((path) => !['/ok', '/insufficient'].includes(path)))(
    'treats %s as an unknown outcome',
    async (path) => {
      await expect(request(`${base}${path}`)).rejects.toBeInstanceOf(UnknownOutcomeError);
    },
  );

  it.each(['/silent', '/stalled-body'])('times out on %s', async (path) => {
    await expect(request(`${base}${path}`, {}, 200)).rejects.toBeInstanceOf(UnknownOutcomeError);
  });

  it('treats a refused connection as an unknown outcome', async () => {
    await expect(request('http://127.0.0.1:1/')).rejects.toBeInstanceOf(UnknownOutcomeError);
  });
});
