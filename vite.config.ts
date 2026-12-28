import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { handleProxyRequest } from './functions/api';

interface DevIncomingRequest {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  on(event: 'data', listener: (chunk: Uint8Array | string) => void): void;
  on(event: 'end', listener: () => void): void;
  on(event: 'error', listener: (err: unknown) => void): void;
}

function readNodeRequestBody(req: DevIncomingRequest): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    const encoder = new TextEncoder();
    req.on('data', (chunk) => {
      chunks.push(typeof chunk === 'string' ? encoder.encode(chunk) : new Uint8Array(chunk));
    });
    req.on('end', () => {
      const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
      const merged = new Uint8Array(new ArrayBuffer(total));
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }
      resolve(merged);
    });
    req.on('error', reject);
  });
}

function localPagesApiProxy(): Plugin {
  return {
    name: 'local-pages-api-proxy',
    configureServer(server) {
      server.middlewares.use('/api', async (rawReq, res, next) => {
        const req = rawReq as unknown as DevIncomingRequest;
        if (req.url && req.url !== '/' && req.url !== '') {
          next();
          return;
        }
        try {
          const method = (req.method || 'GET').toUpperCase();
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (Array.isArray(value)) {
              for (const v of value) headers.append(key, v);
            } else if (typeof value === 'string') {
              headers.set(key, value);
            }
          }
          const host = typeof req.headers.host === 'string' ? req.headers.host : 'localhost';
          const bodyBytes =
            method === 'GET' || method === 'HEAD' ? undefined : await readNodeRequestBody(req);
          const webRequest = new Request(`http://${host}/api`, {
            method,
            headers,
            body: bodyBytes ? new Blob([bodyBytes]) : undefined,
          });
          const webResponse = await handleProxyRequest(webRequest);
          res.statusCode = webResponse.status;
          webResponse.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          const responseBytes = new Uint8Array(await webResponse.arrayBuffer());
          res.end(responseBytes);
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localPagesApiProxy()],
});
