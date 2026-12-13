import net from 'net';

const ALLOWED_PROXY_PROTOCOLS = new Set(['http:', 'https:', 'socks5:']);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
]);

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }

  const [a, b, c, d] = parts;

  // Unspecified 0.0.0.0/8
  if (a === 0) return true;

  // Loopback 127.0.0.0/8
  if (a === 127) return true;

  // Link-local & AWS/GCP/Azure metadata 169.254.0.0/16
  if (a === 169 && b === 254) return true;

  // Alibaba Cloud metadata 100.100.100.200
  if (a === 100 && b === 100 && c === 100 && d === 200) return true;

  return false;
}

function expandIpv6(raw: string): string | null {
  const ip = raw.toLowerCase().replace(/^\[|\]$/g, '');
  const zoneIdx = ip.indexOf('%');
  const cleaned = zoneIdx >= 0 ? ip.slice(0, zoneIdx) : ip;

  // Handle IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or 0:0:0:0:0:ffff:127.0.0.1)
  const ipv4MappedMatch = cleaned.match(/^(.*):(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (ipv4MappedMatch) {
    const prefix = ipv4MappedMatch[1];
    const ipv4 = ipv4MappedMatch[2];
    if (net.isIPv4(ipv4)) {
      const octets = ipv4.split('.').map(Number);
      const hi = ((octets[0] << 8) | octets[1]).toString(16);
      const lo = ((octets[2] << 8) | octets[3]).toString(16);
      return expandIpv6(`${prefix}:${hi}:${lo}`);
    }
    return null;
  }

  const halves = cleaned.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && missing < 0) return null;

  const groups =
    halves.length === 2
      ? [...left, ...Array<string>(missing).fill('0'), ...right]
      : left;

  if (groups.length !== 8) return null;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
  }

  return groups.map((g) => g.padStart(4, '0')).join(':');
}

function isBlockedIpv6(raw: string): boolean {
  const expanded = expandIpv6(raw);
  if (!expanded) return true;

  // Unspecified ::
  if (expanded === '0000:0000:0000:0000:0000:0000:0000:0000') return true;

  // Loopback ::1
  if (expanded === '0000:0000:0000:0000:0000:0000:0000:0001') return true;

  // AWS EC2 IPv6 metadata fd00:ec2::254
  if (expanded === 'fd00:0ec2:0000:0000:0000:0000:0000:0254') return true;

  const firstGroup = parseInt(expanded.slice(0, 4), 16);
  // Link-local fe80::/10
  if ((firstGroup & 0xffc0) === 0xfe80) return true;

  // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96) embedded IPv4 addresses
  if (
    expanded.startsWith('0000:0000:0000:0000:0000:ffff:') ||
    expanded.startsWith('0000:0000:0000:0000:0000:0000:')
  ) {
    const hi = parseInt(expanded.slice(30, 34), 16);
    const lo = parseInt(expanded.slice(35, 39), 16);
    const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isBlockedIpv4(ipv4);
  }

  return false;
}

export function validateProxyUrl(raw: string): {
  valid: boolean;
  reason?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { valid: false, reason: 'Proxy URL is not a valid URL.' };
  }

  if (!ALLOWED_PROXY_PROTOCOLS.has(parsed.protocol)) {
    return {
      valid: false,
      reason: 'Proxy URL must use http://, https://, or socks5://.',
    };
  }

  const rawHost = parsed.hostname.trim().toLowerCase();
  if (!rawHost) {
    return { valid: false, reason: 'Proxy URL must include a hostname.' };
  }

  const unbracketed = rawHost.replace(/^\[|\]$/g, '');
  if (
    BLOCKED_HOSTNAMES.has(unbracketed) ||
    unbracketed.endsWith('.localhost')
  ) {
    return {
      valid: false,
      reason: 'Proxy URL cannot target localhost or cloud metadata hosts.',
    };
  }

  const ipVersion = net.isIP(unbracketed);
  if ((rawHost.startsWith('[') || rawHost.endsWith(']')) && ipVersion !== 6) {
    return {
      valid: false,
      reason: 'Proxy URL contains an invalid IPv6 host literal.',
    };
  }
  if (ipVersion === 4 && isBlockedIpv4(unbracketed)) {
    return {
      valid: false,
      reason:
        'Proxy URL cannot target loopback, unspecified, link-local, or cloud metadata IPs.',
    };
  }

  if (ipVersion === 6 && isBlockedIpv6(unbracketed)) {
    return {
      valid: false,
      reason:
        'Proxy URL cannot target loopback, unspecified, link-local, or cloud metadata IPv6 addresses.',
    };
  }

  return { valid: true };
}

export function isValidSafeProxyUrl(value: string): boolean {
  return validateProxyUrl(value).valid;
}