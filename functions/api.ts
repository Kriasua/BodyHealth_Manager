export interface PagesFunctionContext {
  request: Request;
}

interface ProxyRequestBody {
  baseUrl: string;
  apiKey: string;
  payload: Record<string, unknown>;
}

const MAX_REQUEST_BODY_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_UPSTREAM_ERROR_MESSAGE_LENGTH = 500;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

function createJsonResponse(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

async function readBoundedText(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; reason: 'TOO_LARGE' }> {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { ok: false, reason: 'TOO_LARGE' };
    }
  }

  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          return { ok: false, reason: 'TOO_LARGE' };
        }
        chunks.push(value);
      }
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    return { ok: true, text: new TextDecoder().decode(combined) };
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    return { ok: false, reason: 'TOO_LARGE' };
  }
  return { ok: true, text: new TextDecoder().decode(buffer) };
}

function parseProxyRequestBody(
  rawText: string,
): { ok: true; value: ProxyRequestBody } | { ok: false; message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, message: 'Request body must be valid JSON.' };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, message: 'Request body must be a JSON object.' };
  }

  const record = parsed as Record<string, unknown>;
  const baseUrl = typeof record.baseUrl === 'string' ? record.baseUrl.trim() : '';
  const apiKey = typeof record.apiKey === 'string' ? record.apiKey.trim() : '';
  const payload = record.payload;

  if (!baseUrl) {
    return { ok: false, message: 'Missing or invalid required field: baseUrl.' };
  }
  if (!apiKey) {
    return { ok: false, message: 'Missing or invalid required field: apiKey.' };
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return { ok: false, message: 'Missing or invalid required field: payload.' };
  }

  return {
    ok: true,
    value: {
      baseUrl,
      apiKey,
      payload: payload as Record<string, unknown>,
    },
  };
}

function isPrivateOrBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const octets = parts.map((p) => Number(p));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = octets;
  if (a === undefined || b === undefined) return false;

  // 0.0.0.0/8 (unspecified / "this network")
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC1918 private)
  if (a === 10) return true;
  // 100.64.0.0/10 (CGNAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC1918 private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.168.0.0/16 (RFC1918 private)
  if (a === 192 && b === 168) return true;

  return false;
}

function isPrivateOrBlockedIpv6(rawHost: string): boolean {
  const host = rawHost.toLowerCase();

  // Loopback & unspecified
  if (host === '::1' || host === '::' || host === '0:0:0:0:0:0:0:1' || host === '0:0:0:0:0:0:0:0') {
    return true;
  }

  // Unique local fc00::/7 (fc00:: - fdff::)
  if (host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }

  // Link-local fe80::/10 (fe80:: - febf::)
  if (/^fe[89ab]/.test(host)) {
    return true;
  }

  // IPv4-mapped IPv6 ::ffff:a.b.c.d or normalized hex ::ffff:XXXX:XXXX
  if (host.startsWith('::ffff:')) {
    const suffix = host.slice('::ffff:'.length);
    if (suffix.includes('.')) {
      return isPrivateOrBlockedIpv4(suffix);
    }
    const hexParts = suffix.split(':');
    const [hiPart, loPart] = hexParts;
    if (hexParts.length === 2 && hiPart !== undefined && loPart !== undefined) {
      const hi = Number.parseInt(hiPart, 16);
      const lo = Number.parseInt(loPart, 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrBlockedIpv4(ipv4);
      }
    }
    return true;
  }

  return false;
}

function isBlockedHostname(rawHostname: string): boolean {
  // Strip IPv6 brackets and any trailing DNS root dot
  const stripped = rawHostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (!stripped) return true;

  if (
    stripped === 'localhost' ||
    stripped.endsWith('.localhost') ||
    stripped.endsWith('.local') ||
    stripped.endsWith('.internal')
  ) {
    return true;
  }

  // IPv6 literal
  if (stripped.includes(':')) {
    return isPrivateOrBlockedIpv6(stripped);
  }

  // IPv4 literal
  if (/^\d+\.\d+\.\d+\.\d+$/.test(stripped)) {
    return isPrivateOrBlockedIpv4(stripped);
  }

  return false;
}

function validateAndNormalizeBaseUrl(
  rawBaseUrl: string,
): { ok: true; chatCompletionsUrl: string } | { ok: false; message: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl);
  } catch {
    return { ok: false, message: 'baseUrl must be a valid HTTPS URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, message: 'baseUrl must use the https:// protocol.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, message: 'baseUrl must not contain embedded credentials.' };
  }

  if (isBlockedHostname(parsed.hostname)) {
    return { ok: false, message: 'baseUrl hostname is not allowed.' };
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const chatPath = normalizedPath.endsWith('/chat/completions')
    ? normalizedPath
    : `${normalizedPath}/chat/completions`;

  return {
    ok: true,
    chatCompletionsUrl: `${parsed.origin}${chatPath}`,
  };
}

async function extractSanitizedUpstreamErrorMessage(
  upstreamResponse: Response,
  apiKey: string,
): Promise<string> {
  let rawMessage = `Upstream model endpoint returned HTTP ${upstreamResponse.status}.`;
  try {
    const rawText = await upstreamResponse.text();
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText) as {
          error?: { message?: unknown } | string;
          message?: unknown;
        };
        if (typeof parsed?.error === 'object' && parsed.error !== null && typeof parsed.error.message === 'string') {
          rawMessage = parsed.error.message;
        } else if (typeof parsed?.error === 'string') {
          rawMessage = parsed.error;
        } else if (typeof parsed?.message === 'string') {
          rawMessage = parsed.message;
        } else {
          rawMessage = rawText;
        }
      } catch {
        rawMessage = rawText;
      }
    }
  } catch {
    // Fall back to generic status message
  }

  const redacted = apiKey ? rawMessage.split(apiKey).join('[REDACTED]') : rawMessage;
  if (redacted.length > MAX_UPSTREAM_ERROR_MESSAGE_LENGTH) {
    return `${redacted.slice(0, MAX_UPSTREAM_ERROR_MESSAGE_LENGTH - 3)}...`;
  }
  return redacted;
}

export async function handleProxyRequest(
  request: Request,
  upstreamFetch?: typeof fetch,
): Promise<Response> {
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: CORS_HEADERS,
    });
  }

  if (method !== 'POST') {
    return createJsonResponse(
      {
        error: {
          code: 'METHOD_NOT_ALLOWED',
          message: 'Only POST and OPTIONS requests are allowed.',
        },
      },
      405,
      { Allow: 'POST, OPTIONS' },
    );
  }

  const bodyResult = await readBoundedText(request, MAX_REQUEST_BODY_BYTES);
  if (!bodyResult.ok) {
    return createJsonResponse(
      {
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds the 4 MB limit.',
        },
      },
      413,
    );
  }

  const parsedBody = parseProxyRequestBody(bodyResult.text);
  if (!parsedBody.ok) {
    return createJsonResponse(
      {
        error: {
          code: 'INVALID_REQUEST',
          message: parsedBody.message,
        },
      },
      400,
    );
  }

  const urlValidation = validateAndNormalizeBaseUrl(parsedBody.value.baseUrl);
  if (!urlValidation.ok) {
    return createJsonResponse(
      {
        error: {
          code: 'INVALID_BASE_URL',
          message: urlValidation.message,
        },
      },
      400,
    );
  }

  const fetchImpl = upstreamFetch ?? globalThis.fetch;
  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetchImpl(urlValidation.chatCompletionsUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${parsedBody.value.apiKey}`,
      },
      body: JSON.stringify(parsedBody.value.payload),
    });
  } catch {
    return createJsonResponse(
      {
        error: {
          code: 'UPSTREAM_NETWORK_ERROR',
          message: 'Failed to reach upstream model endpoint.',
        },
      },
      502,
    );
  }

  if (!upstreamResponse.ok) {
    const sanitizedMessage = await extractSanitizedUpstreamErrorMessage(
      upstreamResponse,
      parsedBody.value.apiKey,
    );
    return createJsonResponse(
      {
        error: {
          code: 'UPSTREAM_ERROR',
          status: upstreamResponse.status,
          message: sanitizedMessage,
        },
      },
      upstreamResponse.status,
    );
  }

  const contentType = upstreamResponse.headers.get('Content-Type') ?? 'application/json; charset=utf-8';
  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    headers: {
      'Content-Type': contentType,
      ...CORS_HEADERS,
    },
  });
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  return handleProxyRequest(context.request);
}
