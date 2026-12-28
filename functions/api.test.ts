// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { handleProxyRequest, onRequest } from './api';

describe('Pages Function /api stateless LLM proxy', () => {
  describe('HTTP method & CORS preflight', () => {
    it('responds 204 with CORS headers for OPTIONS preflight without calling upstream', async () => {
      const upstreamFetch = vi.fn<typeof fetch>();
      const request = new Request('https://calorie.example.com/api', {
        method: 'OPTIONS',
      });

      const response = await handleProxyRequest(request, upstreamFetch);

      expect(response.status).toBe(204);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST');
      expect(response.headers.get('Access-Control-Allow-Methods')).toContain('OPTIONS');
      expect(response.headers.get('Access-Control-Allow-Headers')).toContain('Content-Type');
      expect(upstreamFetch).not.toHaveBeenCalled();
    });

    it.each(['GET', 'PUT', 'DELETE', 'PATCH'])(
      'rejects %s requests with 405 and CORS headers without calling upstream',
      async (method) => {
        const upstreamFetch = vi.fn<typeof fetch>();
        const request = new Request('https://calorie.example.com/api', { method });

        const response = await handleProxyRequest(request, upstreamFetch);

        expect(response.status).toBe(405);
        expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
        expect(response.headers.get('Allow')).toContain('POST');
        const body = await response.json();
        expect(body.error.code).toBe('METHOD_NOT_ALLOWED');
        expect(upstreamFetch).not.toHaveBeenCalled();
      },
    );
  });

  describe('request body size limit (4 MB)', () => {
    const MAX_BYTES = 4 * 1024 * 1024;

    it('rejects requests whose Content-Length exceeds 4 MB with 413 before forwarding', async () => {
      const upstreamFetch = vi.fn<typeof fetch>();
      const request = new Request('https://calorie.example.com/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(MAX_BYTES + 1),
        },
        body: '{}',
      });

      const response = await handleProxyRequest(request, upstreamFetch);

      expect(response.status).toBe(413);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      const body = await response.json();
      expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
      expect(upstreamFetch).not.toHaveBeenCalled();
    });

    it('rejects requests whose actual body exceeds 4 MB with 413 even without Content-Length header', async () => {
      const upstreamFetch = vi.fn<typeof fetch>();
      const oversizedPayload = 'a'.repeat(MAX_BYTES + 10);
      const request = new Request('https://calorie.example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: oversizedPayload,
      });

      const response = await handleProxyRequest(request, upstreamFetch);

      expect(response.status).toBe(413);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      const body = await response.json();
      expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
      expect(upstreamFetch).not.toHaveBeenCalled();
    });
  });

  describe('required fields & JSON validation', () => {
    it('rejects malformed JSON with 400', async () => {
      const upstreamFetch = vi.fn<typeof fetch>();
      const request = new Request('https://calorie.example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-json',
      });

      const response = await handleProxyRequest(request, upstreamFetch);

      expect(response.status).toBe(400);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      const body = await response.json();
      expect(body.error.code).toBe('INVALID_REQUEST');
      expect(upstreamFetch).not.toHaveBeenCalled();
    });

    it.each([
      ['missing baseUrl', { apiKey: 'sk-test', payload: { model: 'm', messages: [] } }],
      ['blank baseUrl', { baseUrl: '   ', apiKey: 'sk-test', payload: { model: 'm', messages: [] } }],
      ['missing apiKey', { baseUrl: 'https://api.deepseek.com/v1', payload: { model: 'm', messages: [] } }],
      ['blank apiKey', { baseUrl: 'https://api.deepseek.com/v1', apiKey: '  ', payload: { model: 'm', messages: [] } }],
      ['missing payload', { baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-test' }],
      ['non-object payload (array)', { baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-test', payload: [] }],
      ['non-object payload (string)', { baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-test', payload: 'hello' }],
    ])('rejects request with %s returning 400', async (_label, bodyObj) => {
      const upstreamFetch = vi.fn<typeof fetch>();
      const request = new Request('https://calorie.example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyObj),
      });

      const response = await handleProxyRequest(request, upstreamFetch);

      expect(response.status).toBe(400);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      const body = await response.json();
      expect(body.error.code).toBe('INVALID_REQUEST');
      expect(upstreamFetch).not.toHaveBeenCalled();
    });
  });

  describe('baseUrl HTTPS & SSRF security validation', () => {
    it.each([
      ['http scheme', 'http://api.deepseek.com/v1'],
      ['ftp scheme', 'ftp://api.deepseek.com/v1'],
      ['malformed URL', 'not-a-valid-url'],
      ['embedded credentials', 'https://user:pass@api.deepseek.com/v1'],
      ['localhost', 'https://localhost/v1'],
      ['localhost with port', 'https://localhost:8080/v1'],
      ['localhost trailing dot', 'https://localhost./v1'],
      ['subdomain of localhost', 'https://api.localhost/v1'],
      ['IPv4 loopback 127.0.0.1', 'https://127.0.0.1/v1'],
      ['IPv4 loopback range', 'https://127.0.0.2/v1'],
      ['IPv4 unspecified 0.0.0.0', 'https://0.0.0.0/v1'],
      ['IPv6 loopback ::1', 'https://[::1]/v1'],
      ['IPv6 unspecified ::', 'https://[::]/v1'],
      ['RFC1918 10.x', 'https://10.0.0.1/v1'],
      ['RFC1918 172.16.x', 'https://172.16.0.1/v1'],
      ['RFC1918 172.31.x', 'https://172.31.255.254/v1'],
      ['RFC1918 192.168.x', 'https://192.168.1.10/v1'],
      ['link-local metadata 169.254.x', 'https://169.254.169.254/latest/meta-data'],
      ['IPv6 unique local fc00::/7', 'https://[fc00::1]/v1'],
      ['IPv6 unique local fd00::/8', 'https://[fd12:3456:789a::1]/v1'],
      ['IPv6 link-local fe80::/10', 'https://[fe80::1]/v1'],
      ['IPv4-mapped IPv6 loopback', 'https://[::ffff:127.0.0.1]/v1'],
      ['IPv4-mapped IPv6 private', 'https://[::ffff:10.0.0.5]/v1'],
      ['.local hostname', 'https://my-mac.local/v1'],
      ['.internal hostname', 'https://metadata.google.internal/v1'],
      ['.internal trailing dot', 'https://service.internal./v1'],
    ])('rejects %s (%s) with 400 and never forwards upstream', async (_label, baseUrl) => {
      const upstreamFetch = vi.fn<typeof fetch>();
      const request = new Request('https://calorie.example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl,
          apiKey: 'sk-secret-key',
          payload: { model: 'deepseek-chat', messages: [{ role: 'user', content: 'hi' }] },
        }),
      });

      const response = await handleProxyRequest(request, upstreamFetch);

      expect(response.status).toBe(400);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      const body = await response.json();
      expect(body.error.code).toBe('INVALID_BASE_URL');
      expect(upstreamFetch).not.toHaveBeenCalled();
    });
  });

  describe('stateless upstream forwarding & response passthrough', () => {
    it('forwards valid POST request to normalized /chat/completions with Bearer apiKey and passes through upstream JSON with CORS headers', async () => {
      const upstreamPayload = {
        id: 'chatcmpl-123',
        choices: [
          {
            message: {
              role: 'assistant',
              content: JSON.stringify({
                items: [
                  {
                    name: '白米饭',
                    portion: '150g',
                    nutrition: { calories: 174, protein: 3.9, carbs: 38.9, fat: 0.4 },
                  },
                ],
              }),
            },
          },
        ],
      };

      const upstreamFetch = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify(upstreamPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      const clientPayload = {
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: '一碗白米饭 150g' }],
        temperature: 0.2,
      };

      const request = new Request('https://calorie.example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: 'https://api.deepseek.com/v1/',
          apiKey: 'sk-user-byok-key',
          payload: clientPayload,
        }),
      });

      const response = await handleProxyRequest(request, upstreamFetch);

      expect(upstreamFetch).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = upstreamFetch.mock.calls[0];
      expect(calledUrl).toBe('https://api.deepseek.com/v1/chat/completions');
      expect(calledInit?.method).toBe('POST');
      const headers = new Headers(calledInit?.headers);
      expect(headers.get('Authorization')).toBe('Bearer sk-user-byok-key');
      expect(headers.get('Content-Type')).toBe('application/json');
      expect(JSON.parse(String(calledInit?.body))).toEqual(clientPayload);

      expect(response.status).toBe(200);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(response.headers.get('Content-Type')).toContain('application/json');
      expect(await response.json()).toEqual(upstreamPayload);
    });

    it('normalizes baseUrl without trailing slash and does not duplicate /chat/completions', async () => {
      const upstreamFetch = vi.fn<typeof fetch>().mockImplementation(async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      const req1 = new Request('https://calorie.example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'sk-1',
          payload: { model: 'gpt-4o-mini', messages: [] },
        }),
      });
      await handleProxyRequest(req1, upstreamFetch);

      const req2 = new Request('https://calorie.example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: 'https://api.openai.com/v1/chat/completions',
          apiKey: 'sk-2',
          payload: { model: 'gpt-4o-mini', messages: [] },
        }),
      });
      await handleProxyRequest(req2, upstreamFetch);

      expect(upstreamFetch.mock.calls[0][0]).toBe('https://api.openai.com/v1/chat/completions');
      expect(upstreamFetch.mock.calls[1][0]).toBe('https://api.openai.com/v1/chat/completions');
    });

    it('exposes Cloudflare Pages Function onRequest entrypoint delegating to global fetch', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      try {
        const request = new Request('https://calorie.example.com/api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            baseUrl: 'https://api.deepseek.com',
            apiKey: 'sk-global',
            payload: { model: 'deepseek-chat', messages: [] },
          }),
        });

        const response = await onRequest({ request });
        expect(response.status).toBe(200);
        expect(fetchSpy).toHaveBeenCalledWith(
          'https://api.deepseek.com/chat/completions',
          expect.objectContaining({ method: 'POST' }),
        );
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('upstream error sanitization & zero sensitive logging', () => {
    it('passes through upstream 4xx/5xx status with sanitized error message and redacts apiKey if echoed', async () => {
      const secretKey = 'sk-super-secret-999';
      const upstreamFetch = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              message: `Incorrect API key provided: ${secretKey}. ${'x'.repeat(800)}`,
            },
          }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );

      const request = new Request('https://calorie.example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: 'https://api.openai.com/v1',
          apiKey: secretKey,
          payload: { model: 'gpt-4o-mini', messages: [] },
        }),
      });

      const response = await handleProxyRequest(request, upstreamFetch);

      expect(response.status).toBe(401);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      const body = await response.json();
      expect(body.error.code).toBe('UPSTREAM_ERROR');
      expect(body.error.status).toBe(401);
      expect(body.error.message).not.toContain(secretKey);
      expect(body.error.message).toContain('[REDACTED]');
      expect(body.error.message.length).toBeLessThanOrEqual(500);
    });

    it('returns 502 with sanitized JSON error when upstream fetch throws a network error', async () => {
      const secretKey = 'sk-never-leak-me';
      const upstreamFetch = vi
        .fn<typeof fetch>()
        .mockRejectedValue(new Error(`ECONNREFUSED internal stack with ${secretKey}`));

      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        const request = new Request('https://calorie.example.com/api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            baseUrl: 'https://api.deepseek.com/v1',
            apiKey: secretKey,
            payload: { model: 'deepseek-chat', messages: [{ role: 'user', content: '牛肉面' }] },
          }),
        });

        const response = await handleProxyRequest(request, upstreamFetch);

        expect(response.status).toBe(502);
        expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
        const text = await response.text();
        expect(text).not.toContain(secretKey);
        expect(text).not.toContain('ECONNREFUSED');
        const body = JSON.parse(text);
        expect(body.error.code).toBe('UPSTREAM_NETWORK_ERROR');

        // Verify no sensitive data was logged
        const allLogs = [
          ...logSpy.mock.calls.flat(),
          ...errorSpy.mock.calls.flat(),
          ...warnSpy.mock.calls.flat(),
        ].join(' ');
        expect(allLogs).not.toContain(secretKey);
        expect(allLogs).not.toContain('牛肉面');
      } finally {
        logSpy.mockRestore();
        errorSpy.mockRestore();
        warnSpy.mockRestore();
      }
    });
  });
});
