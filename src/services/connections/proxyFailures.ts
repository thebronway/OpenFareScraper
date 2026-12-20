/**
 * Plain-English messages for the status codes proxy-chain returns when the upstream proxy fails.
 * See proxy-chain's badGatewayStatusCodes. Messages never include the proxy address or credentials.
 */
const PROXY_FAILURE_MESSAGES: Record<number, string> = {
  407: 'The proxy asked for a username and password that were not accepted.',
  502: 'The proxy could not reach the website.',
  504: 'The proxy did not respond in time.',
  590: 'The proxy returned an error.',
  592: 'The proxy sent an invalid response.',
  593: "The proxy's hostname could not be found.",
  594: 'The proxy refused the connection. Check that it is running and the port is correct.',
  595: 'The connection to the proxy was reset.',
  596: 'The connection to the proxy closed unexpectedly.',
  597: 'The proxy rejected the username or password.',
  599: 'The proxy failed with an unknown error.',
};

/**
 * SOCKS failures all arrive as 599, with the real reason in the status text. That text can hold
 * the proxy's IP address or hostname, so it is matched to a fixed message and never shown.
 */
const SOCKS_REASON_PATTERNS: Array<[RegExp, string]> = [
  [/authentication failed|no accepted authentication type/i, PROXY_FAILURE_MESSAGES[597]],
  [/notallowed|not allowed/i, 'The proxy did not allow the connection. Check the username and password.'],
  [/ECONNREFUSED/, PROXY_FAILURE_MESSAGES[594]],
  [/ENOTFOUND|EAI_AGAIN/, PROXY_FAILURE_MESSAGES[593]],
  [/timed out|ETIMEDOUT/i, PROXY_FAILURE_MESSAGES[504]],
  [/ECONNRESET|socket closed/i, PROXY_FAILURE_MESSAGES[595]],
  [/rejected connection/i, PROXY_FAILURE_MESSAGES[502]],
];

export function describeProxyFailure(
  statusCode: number,
  statusMessage?: string | null
): string {
  if (statusCode === 599 && statusMessage) {
    for (const [pattern, message] of SOCKS_REASON_PATTERNS) {
      if (pattern.test(statusMessage)) return message;
    }
  }
  return (
    PROXY_FAILURE_MESSAGES[statusCode] ??
    `The proxy returned HTTP ${statusCode}.`
  );
}
