import http from 'http';
import https from 'https';
import net from 'net';
import tls from 'tls';
import { describeProxyFailure } from './proxyFailures';
import { startProxyForwarder, type ProxyForwarder } from './proxyForwarder';

export interface IpEchoTarget {
  hostname: string;
  port: number;
  path: string;
  useTls: boolean;
}

/** Public IP echo service. Returns {"ip":"203.0.113.7"} and needs no API key. */
export const DEFAULT_IP_ECHO_TARGET: IpEchoTarget = {
  hostname: 'api.ipify.org',
  port: 443,
  path: '/?format=json',
  useTls: true,
};

const TEST_TIMEOUT_MS = 15_000;

export interface ConnectionTestResult {
  ok: boolean;
  publicIp: string | null;
  latencyMs: number;
  error: string | null;
}

export interface ConnectionTestDeps {
  startForwarder: (upstreamProxyUrl: string) => Promise<ProxyForwarder>;
  target: IpEchoTarget;
  timeoutMs: number;
}

const defaultDeps: ConnectionTestDeps = {
  startForwarder: startProxyForwarder,
  target: DEFAULT_IP_ECHO_TARGET,
  timeoutMs: TEST_TIMEOUT_MS,
};

class ConnectionTestError extends Error {}

/** Opens a CONNECT tunnel through the local forwarder, the same path Chromium uses. */
function openTunnel(
  forwarderUrl: string,
  target: IpEchoTarget,
  timeoutMs: number
): Promise<net.Socket> {
  const forwarder = new URL(forwarderUrl);
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: forwarder.hostname,
      port: Number(forwarder.port),
      method: 'CONNECT',
      path: `${target.hostname}:${target.port}`,
      headers: { Host: `${target.hostname}:${target.port}` },
      timeout: timeoutMs,
    });
    req.once('connect', (res, socket) => {
      if (res.statusCode === 200) {
        resolve(socket);
        return;
      }
      socket.destroy();
      reject(
        new ConnectionTestError(
          describeProxyFailure(res.statusCode ?? 0, res.statusMessage)
        )
      );
    });
    req.once('timeout', () => {
      req.destroy();
      reject(new ConnectionTestError(describeProxyFailure(504)));
    });
    req.once('error', () => {
      reject(
        new ConnectionTestError('Could not start the local proxy forwarder.')
      );
    });
    req.end();
  });
}

function fetchEchoBody(
  target: IpEchoTarget,
  timeoutMs: number,
  tunnel: net.Socket | null
): Promise<string> {
  return new Promise((resolve, reject) => {
    const transport = target.useTls ? https : http;
    const req = transport.request(
      {
        host: target.hostname,
        port: target.port,
        path: target.path,
        method: 'GET',
        agent: false,
        timeout: timeoutMs,
        headers: { Accept: 'application/json' },
        ...(tunnel
          ? {
              createConnection: () =>
                target.useTls
                  ? tls.connect({ socket: tunnel, servername: target.hostname })
                  : tunnel,
            }
          : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > 4096) {
            req.destroy();
            reject(new ConnectionTestError('The IP check returned too much data.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            reject(
              new ConnectionTestError(
                `The IP check service returned HTTP ${res.statusCode}.`
              )
            );
            return;
          }
          resolve(Buffer.concat(chunks).toString('utf8'));
        });
      }
    );
    req.once('timeout', () => {
      req.destroy();
      reject(new ConnectionTestError('The IP check did not respond in time.'));
    });
    req.once('error', (err) => {
      reject(
        err instanceof ConnectionTestError
          ? err
          : new ConnectionTestError('Could not reach the IP check service.')
      );
    });
    req.end();
  });
}

export function parsePublicIp(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { ip?: unknown };
    const ip = typeof parsed.ip === 'string' ? parsed.ip.trim() : '';
    return net.isIP(ip) ? ip : null;
  } catch {
    return null;
  }
}

/**
 * Checks that a connection works and reports the public IP address websites see.
 * Pass null to test the direct connection. Errors never include the proxy address or credentials.
 */
export async function testConnection(
  proxyUrl: string | null,
  overrides?: Partial<ConnectionTestDeps>
): Promise<ConnectionTestResult> {
  const deps = { ...defaultDeps, ...overrides };
  const startedAt = Date.now();
  let forwarder: ProxyForwarder | null = null;

  try {
    let tunnel: net.Socket | null = null;
    if (proxyUrl) {
      forwarder = await deps.startForwarder(proxyUrl);
      tunnel = await openTunnel(forwarder.url, deps.target, deps.timeoutMs);
    }
    const body = await fetchEchoBody(deps.target, deps.timeoutMs, tunnel);
    const publicIp = parsePublicIp(body);
    if (!publicIp) {
      throw new ConnectionTestError('The IP check returned an unexpected response.');
    }
    return {
      ok: true,
      publicIp,
      latencyMs: Date.now() - startedAt,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      publicIp: null,
      latencyMs: Date.now() - startedAt,
      error:
        err instanceof ConnectionTestError
          ? err.message
          : 'The connection test failed.',
    };
  } finally {
    await forwarder?.close();
  }
}
