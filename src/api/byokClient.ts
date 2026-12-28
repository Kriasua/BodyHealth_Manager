import type { ByokConfig } from '../domain/types';

export const EMPTY_BYOK_CONFIG: ByokConfig = {
  apiKey: '',
  baseUrl: '',
  model: '',
};

export interface ProxyChatRequest {
  baseUrl: string;
  apiKey: string;
  payload: Record<string, unknown>;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export interface ProxyErrorEnvelope {
  error?: {
    code?: string;
    status?: number;
    message?: string;
  };
}

export function normalizeByokConfig(config: ByokConfig): ByokConfig {
  return {
    apiKey: config.apiKey.trim(),
    baseUrl: config.baseUrl.trim(),
    model: config.model.trim(),
  };
}

export function isByokConfigured(config: ByokConfig | null): boolean {
  return Boolean(config && config.apiKey.trim().length > 0);
}

export function validateByokConfigForRequest(config: ByokConfig): string | null {
  const normalized = normalizeByokConfig(config);

  if (!normalized.apiKey) {
    return '请先填写 API Key';
  }
  if (!normalized.baseUrl) {
    return '请先填写 Base URL';
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(normalized.baseUrl);
  } catch {
    return '地址无效：请填写合法的 https:// Base URL';
  }

  if (parsedUrl.protocol !== 'https:') {
    return '地址无效：Base URL 必须使用 https:// 协议';
  }

  if (!normalized.model) {
    return '请先填写 Model 名称';
  }

  return null;
}

export async function callProxyChatCompletions(
  request: ProxyChatRequest,
  signal?: AbortSignal
): Promise<Response> {
  return fetch('/api', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
    signal,
  });
}

export async function parseProxyErrorEnvelope(
  response: Response
): Promise<{ code?: string; message?: string }> {
  try {
    const data = (await response.json()) as ProxyErrorEnvelope;
    if (data?.error && typeof data.error === 'object') {
      return {
        code: typeof data.error.code === 'string' ? data.error.code : undefined,
        message:
          typeof data.error.message === 'string'
            ? data.error.message
            : undefined,
      };
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return {};
}

function formatProxyErrorMessage(
  status: number,
  code?: string,
  detail?: string
): string {
  const suffix = detail ? `（${detail}）` : '';

  if (status === 401 || status === 403) {
    return `认证失败：API Key 无效或无访问权限${suffix}`;
  }

  if (code === 'INVALID_BASE_URL') {
    return `地址无效：请检查 Base URL 是否为合法的公网 HTTPS 地址${suffix}`;
  }

  if (code === 'UPSTREAM_NETWORK_ERROR' || status === 502) {
    return `网络异常：代理无法连接到目标模型服务，请检查 Base URL 与网络状态${suffix}`;
  }

  if (status === 404) {
    return `接口或模型不存在：请检查 Base URL 与 Model 名称${suffix}`;
  }

  if (status === 429) {
    return `请求过于频繁或额度不足（HTTP 429）${suffix}`;
  }

  if (status === 400) {
    return `请求参数无效（HTTP 400）${suffix}`;
  }

  return `连接失败（HTTP ${status}）${suffix}`;
}

export async function testByokConnection(
  config: ByokConfig,
  signal?: AbortSignal
): Promise<ConnectionTestResult> {
  const validationError = validateByokConfigForRequest(config);
  if (validationError) {
    return { ok: false, message: validationError };
  }

  const normalized = normalizeByokConfig(config);

  let response: Response;
  try {
    response = await callProxyChatCompletions(
      {
        baseUrl: normalized.baseUrl,
        apiKey: normalized.apiKey,
        payload: {
          model: normalized.model,
          messages: [{ role: 'user', content: 'Hi' }],
          max_tokens: 1,
        },
      },
      signal
    );
  } catch {
    return {
      ok: false,
      message: '网络异常：无法连接到 /api 代理服务，请检查当前网络连接',
    };
  }

  if (!response.ok) {
    const { code, message } = await parseProxyErrorEnvelope(response);
    return {
      ok: false,
      message: formatProxyErrorMessage(response.status, code, message),
    };
  }

  return {
    ok: true,
    message: `连接成功：模型 ${normalized.model} 可用`,
  };
}
