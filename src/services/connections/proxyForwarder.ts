import { Server } from 'proxy-chain';

export interface ProxyForwarder {
  /** Local proxy address without credentials, e.g. http://127.0.0.1:41234 */
  url: string;
  close: () => Promise<void>;
}

/**
 * Starts a local HTTP proxy on 127.0.0.1 that signs in to the upstream HTTP, HTTPS or SOCKS5
 * proxy on Chromium's behalf. Chromium only ever sees the local address, so credentials never
 * reach the browser and SOCKS5 logins work even though Chromium does not support them.
 */
export async function startProxyForwarder(
  upstreamProxyUrl: string
): Promise<ProxyForwarder> {
  const server = new Server({
    host: '127.0.0.1',
    // Port 0 lets the OS pick a free port; proxy-chain defaults to 8000 when omitted
    port: 0,
    verbose: false,
    prepareRequestFunction: () => ({
      requestAuthentication: false,
      upstreamProxyUrl,
    }),
  });

  await server.listen();

  let closed = false;
  return {
    url: `http://127.0.0.1:${server.port}`,
    close: async () => {
      if (closed) return;
      closed = true;
      try {
        await server.close(true);
      } catch {
        // Ignore an already-closed forwarder
      }
    },
  };
}
