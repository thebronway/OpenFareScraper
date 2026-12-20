import http from 'http';
import type { AddressInfo } from 'net';
import { Server } from 'proxy-chain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parsePublicIp, testConnection, type IpEchoTarget } from '@/services/connections/connectionTest';
import { describeProxyFailure } from '@/services/connections/proxyFailures';
import { startProxyForwarder } from '@/services/connections/proxyForwarder';
import { testConnectionSchema } from '@/utils/validation';

const PROXY_USER = 'ofs-user';
const PROXY_PASS = 'p@ss:word';
const ENCODED_PASS = encodeURIComponent(PROXY_PASS);

let echoServer: http.Server;
let echoTarget: IpEchoTarget;
let upstreamProxy: Server;
let upstreamPort: number;

beforeAll(async () => {
  // Stands in for api.ipify.org
  echoServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ip: '203.0.113.7' }));
  });
  await new Promise<void>((resolve) => echoServer.listen(0, '127.0.0.1', resolve));
  echoTarget = {
    hostname: '127.0.0.1',
    port: (echoServer.address() as AddressInfo).port,
    path: '/',
    useTls: false,
  };

  // Stands in for a remote HTTP proxy that requires a login
  upstreamProxy = new Server({
    host: '127.0.0.1',
    port: 0,
    prepareRequestFunction: ({ username, password }) => ({
      requestAuthentication: username !== PROXY_USER || password !== PROXY_PASS,
    }),
  });
  await upstreamProxy.listen();
  upstreamPort = upstreamProxy.port;
});

afterAll(async () => {
  await upstreamProxy.close(true);
  await new Promise<void>((resolve) => echoServer.close(() => resolve()));
});

describe('v0.7.13 proxy forwarder and Test Connection', () => {
  it('reaches the target through a proxy that requires a login', async () => {
    const result = await testConnection(
      `http://${PROXY_USER}:${ENCODED_PASS}@127.0.0.1:${upstreamPort}`,
      { target: echoTarget, timeoutMs: 5000 }
    );
    expect(result).toMatchObject({ ok: true, publicIp: '203.0.113.7', error: null });
  });

  it('reports a rejected login without revealing the credentials', async () => {
    const result = await testConnection(
      `http://${PROXY_USER}:wrong-secret@127.0.0.1:${upstreamPort}`,
      { target: echoTarget, timeoutMs: 5000 }
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/password/i);
    expect(result.error).not.toContain('wrong-secret');
    expect(result.error).not.toContain(PROXY_USER);
  });

  it('reports a proxy that is not running', async () => {
    const closed = http.createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const deadPort = (closed.address() as AddressInfo).port;
    await new Promise<void>((resolve) => closed.close(() => resolve()));

    const result = await testConnection(
      `http://${PROXY_USER}:${ENCODED_PASS}@127.0.0.1:${deadPort}`,
      { target: echoTarget, timeoutMs: 5000 }
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/refused/i);
    expect(result.error).not.toContain(String(deadPort));
  });

  it('tests the direct connection when no proxy is given', async () => {
    const result = await testConnection(null, { target: echoTarget, timeoutMs: 5000 });
    expect(result).toMatchObject({ ok: true, publicIp: '203.0.113.7' });
  });

  it('closes the forwarder after each test', async () => {
    let closedCount = 0;
    await testConnection(
      `http://${PROXY_USER}:${ENCODED_PASS}@127.0.0.1:${upstreamPort}`,
      {
        target: echoTarget,
        timeoutMs: 5000,
        startForwarder: async (url) => {
          const forwarder = await startProxyForwarder(url);
          return {
            url: forwarder.url,
            close: async () => {
              closedCount += 1;
              await forwarder.close();
            },
          };
        },
      }
    );
    expect(closedCount).toBe(1);
  });

  it('gives Chromium a local forwarder address with no credentials', async () => {
    const forwarder = await startProxyForwarder(
      `socks5://${PROXY_USER}:${ENCODED_PASS}@proxy.example.com:1080`
    );
    try {
      expect(forwarder.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
      expect(forwarder.url).not.toContain(PROXY_USER);
    } finally {
      await forwarder.close();
    }
  });

  it('accepts only valid public IP addresses from the echo service', () => {
    expect(parsePublicIp('{"ip":"203.0.113.7"}')).toBe('203.0.113.7');
    expect(parsePublicIp('{"ip":"2001:db8::1"}')).toBe('2001:db8::1');
    expect(parsePublicIp('{"ip":"<script>"}')).toBeNull();
    expect(parsePublicIp('not json')).toBeNull();
  });

  it('describes proxy-chain failure codes in plain English', () => {
    expect(describeProxyFailure(597)).toMatch(/username or password/);
    expect(describeProxyFailure(594)).toMatch(/refused/);
    expect(describeProxyFailure(418)).toBe('The proxy returned HTTP 418.');
  });

  it('maps SOCKS5 failure reasons without repeating addresses from them', () => {
    const cases: Array<[string, RegExp]> = [
      ['Socks5 Authentication failed', /username or password/],
      ['Socks5 proxy rejected connection - NotAllowed', /username and password/],
      ['connect ECONNREFUSED 192.168.80.2:1999', /refused/],
      ['getaddrinfo ENOTFOUND proxy.internal.example', /could not be found/],
      ['Proxy connection timed out', /in time/],
    ];
    for (const [reason, expected] of cases) {
      const message = describeProxyFailure(599, reason);
      expect(message).toMatch(expected);
      expect(message).not.toMatch(/192\.168|internal\.example/);
    }
    expect(describeProxyFailure(599, 'something new')).toBe('The proxy failed with an unknown error.');
  });

  it('validates Test Connection requests', () => {
    expect(testConnectionSchema.safeParse({ target: 'direct' }).success).toBe(true);
    expect(testConnectionSchema.safeParse({ target: 'connection', id: 3 }).success).toBe(true);
    expect(testConnectionSchema.safeParse({ target: 'connection', id: 0 }).success).toBe(false);
    expect(testConnectionSchema.safeParse({ target: 'saved' }).success).toBe(false);
    expect(
      testConnectionSchema.safeParse({ target: 'url', proxyUrl: 'socks5://u:p@10.0.0.5:1080' }).success
    ).toBe(true);
    expect(
      testConnectionSchema.safeParse({ target: 'url', proxyUrl: 'http://127.0.0.1:8080' }).success
    ).toBe(false);
    expect(
      testConnectionSchema.safeParse({ target: 'url', proxyUrl: 'ftp://10.0.0.5:21' }).success
    ).toBe(false);
  });
});
