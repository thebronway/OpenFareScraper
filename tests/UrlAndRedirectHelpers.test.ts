import { describe, expect, it } from 'vitest';
import { sanitizeRedirectPath } from '@/utils/redirect';
import { isSafeHttpUrl } from '@/utils/url';

describe('v0.7.5 Shared URL & Redirect Helpers', () => {
  it('allows relative app paths and rejects protocol-relative or external redirects', () => {
    expect(sanitizeRedirectPath('/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectPath('/settings/general?wizard=welcome')).toBe(
      '/settings/general?wizard=welcome'
    );
    expect(sanitizeRedirectPath('  /api-docs  ')).toBe('/api-docs');

    expect(sanitizeRedirectPath(null)).toBe('/dashboard');
    expect(sanitizeRedirectPath(undefined, '/settings/general')).toBe(
      '/settings/general'
    );
    expect(sanitizeRedirectPath('https://evil.example.com')).toBe('/dashboard');
    expect(sanitizeRedirectPath('//evil.example.com/phish')).toBe('/dashboard');
    expect(sanitizeRedirectPath('/\\evil.example.com')).toBe('/dashboard');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/dashboard');
  });

  it('accepts only http:// and https:// URLs in isSafeHttpUrl', () => {
    expect(isSafeHttpUrl('https://github.com/thebronway/OpenFareScraper')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:4001/api/health')).toBe(true);
    expect(isSafeHttpUrl('  https://example.com/path?a=1  ')).toBe(true);

    expect(isSafeHttpUrl(null)).toBe(false);
    expect(isSafeHttpUrl(undefined)).toBe(false);
    expect(isSafeHttpUrl('')).toBe(false);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<h1>hi</h1>')).toBe(false);
    expect(isSafeHttpUrl('ftp://example.com/file')).toBe(false);
    expect(isSafeHttpUrl('/relative/path')).toBe(false);
  });
});