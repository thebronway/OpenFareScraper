import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/db/init';
import { extractGoogleDs1JsonFromHtml } from '@/scraper/google/googleDs1Parser';
import { inspectGoogleShoppingResponse } from '@/scraper/google/googleShoppingTokenInspector';
import { buildGoogleFlightsUrl } from '@/scraper/google/googleUrlBuilder';
import { applyScrapeFilters } from '@/scraper/itineraryFilter';
import { decryptSecret, encryptSecret, isEncryptedPayload } from '@/services/crypto';
import { cleanFlightNumber, normalizeAirlineCode } from '@/utils/airline';
import { supportsGoogleBasicEconomyExclusion } from '@/utils/northAmericaAirports';
import { buildOpenApiSpec } from '@/utils/openapi';
import { validateProxyUrl } from '@/utils/ssrfValidation';
import packageInfo from '../package.json';

describe('BaselineParity — Greenfield SQLite Schema & Constraints', () => {
  it('seeds singleton rows and enforces CHECK constraints in :memory:', () => {
    const memDb = new Database(':memory:');
    try {
      initializeDatabase(memDb);

      const settings = memDb.prepare('SELECT * FROM settings WHERE id = 1').get() as Record<string, unknown>;
      expect(settings).toBeDefined();
      expect(settings.googleMinJitterMs).toBe(4000);
      expect(settings.googleMaxJitterMs).toBe(9000);
      expect(settings.timeFormat).toBe('12h');

      const auth = memDb.prepare('SELECT * FROM auth_config WHERE id = 1').get() as Record<string, unknown>;
      expect(auth.username).toBe('admin');
      expect(auth.sessionDurationDays).toBe(30);

      expect(() => {
        memDb.prepare('UPDATE settings SET googleMaxJitterMs = 1000, googleMinJitterMs = 5000 WHERE id = 1').run();
      }).toThrow();

      expect(() => {
        memDb.prepare("UPDATE settings SET timeFormat = 'invalid' WHERE id = 1").run();
      }).toThrow();
    } finally {
      memDb.close();
    }
  });
});

describe('BaselineParity — Google Flights Protobuf URL & Token Inspection', () => {
  it('encodes Economy Standard (exclude Basic) vs. Basic Economy tokens accurately', () => {
    const standardUrl = new URL(
      buildGoogleFlightsUrl({
        origin: ['DCA', 'IAD'],
        destination: 'LAX',
        departureDate: '2027-02-18',
        cabinClass: 'economy',
        fareTier: 'Standard',
        currency: 'USD',
      })
    );
    expect(standardUrl.searchParams.get('tfu')).toBe('EgYIABABGAA');
    const standardTfs = standardUrl.searchParams.get('tfs')!;
    const standardInspection = inspectGoogleShoppingResponse(JSON.stringify([standardTfs]));
    expect(standardInspection.hasValidQueryToken).toBe(true);
    expect(standardInspection.hasExplicitExclusion).toBe(true);

    const basicUrl = new URL(
      buildGoogleFlightsUrl({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-02-18',
        cabinClass: 'economy',
        fareTier: 'Basic',
        currency: 'USD',
      })
    );
    expect(basicUrl.searchParams.get('tfu')).toBe('EgYIABABGAA');
    const basicTfs = basicUrl.searchParams.get('tfs')!;
    const basicInspection = inspectGoogleShoppingResponse(JSON.stringify([basicTfs]));
    expect(basicInspection.hasValidQueryToken).toBe(true);
    expect(basicInspection.hasExplicitExclusion).toBe(false);
  });

  it('classifies North America Basic-exclusion eligibility and carrier/flight filters', () => {
    expect(supportsGoogleBasicEconomyExclusion(['DCA', 'IAD'], 'LAX')).toBe(true);
    expect(supportsGoogleBasicEconomyExclusion('YYZ', 'SJU')).toBe(true);
    expect(supportsGoogleBasicEconomyExclusion('JFK', 'LHR')).toBe(false);

    expect(normalizeAirlineCode('United Airlines')).toBe('UA');
    expect(normalizeAirlineCode('Unknown')).toBe('XX');
    expect(cleanFlightNumber('UA 1492', 'UA')).toBe('1492');

    const sampleHtml = `<script>AF_initDataCallback({key: 'ds:1', hash: '2', data:[["test",123]], sideChannel: {}});</script>`;
    expect(extractGoogleDs1JsonFromHtml(sampleHtml)).toBe('[["test",123]]');

    const filtered = applyScrapeFilters(
      [
        {
          airline: 'UA',
          airlineName: 'United Airlines',
          flightNumber: '219',
          origin: 'DCA',
          destination: 'LAX',
          price: 249,
          totalPrice: 249,
          departureTime: '2027-02-18 08:00',
          arrivalTime: '2027-02-18 13:15',
          duration: '8h 15m',
          durationMinutes: 495,
          stops: 1,
          isNonstop: false,
          layoverAirports: ['ORD'],
          maxLayoverMinutes: 75,
          provider: 'google',
          legs: [
            {
              airline: 'UA',
              flightNumber: '219',
              origin: 'DCA',
              destination: 'ORD',
              departureTime: '2027-02-18 08:00',
              arrivalTime: '2027-02-18 09:15',
              durationMinutes: 135,
            },
            {
              airline: 'OO',
              flightNumber: '1283',
              origin: 'ORD',
              destination: 'LAX',
              departureTime: '2027-02-18 10:30',
              arrivalTime: '2027-02-18 13:15',
              durationMinutes: 285,
            },
          ],
        },
      ],
      {
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-02-18',
        cabinClass: 'economy',
        fareTier: 'Standard',
        currency: 'USD',
        legs: [
          { airline: 'UA', flightNumber: '219', origin: 'DCA', destination: 'ORD' },
          { airline: 'OO', bookingAirline: 'UA', flightNumber: '1283', origin: 'ORD', destination: 'LAX' },
        ],
      }
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0].price).toBe(249);
  });
});

describe('BaselineParity — Security (AES-256-GCM Crypto & SSRF Proxy Guard)', () => {
  it('encrypts and decrypts secrets and rejects tampered ciphertexts', () => {
    const raw = 'socks5://user:pass@proxy.example.com:1080';
    const encrypted = encryptSecret(raw);
    expect(isEncryptedPayload(encrypted)).toBe(true);
    expect(decryptSecret(encrypted)).toBe(raw);

    const tampered = encrypted.slice(0, -2) + (encrypted.endsWith('00') ? 'ff' : '00');
    expect(() => decryptSecret(tampered)).toThrow();
  });

  it('blocks loopback, link-local, IPv4-mapped IPv6, and cloud metadata proxy URLs', () => {
    expect(validateProxyUrl('http://proxy.example.com:8080').valid).toBe(true);
    expect(validateProxyUrl('socks5://user:pass@198.51.100.20:1080').valid).toBe(true);
    expect(validateProxyUrl('http://[2606:4700:4700::1111]:8080').valid).toBe(true);

    expect(validateProxyUrl('http://localhost:8080').valid).toBe(false);
    expect(validateProxyUrl('http://127.0.0.1:8080').valid).toBe(false);
    expect(validateProxyUrl('http://169.254.169.254:80').valid).toBe(false);
    expect(validateProxyUrl('http://[::1]:8080').valid).toBe(false);
    expect(validateProxyUrl('http://[::ffff:127.0.0.1]:8080').valid).toBe(false);
    expect(validateProxyUrl('http://[::127.0.0.1]:8080').valid).toBe(false);
    expect(validateProxyUrl('http://[fe80::1]:8080').valid).toBe(false);
    expect(validateProxyUrl('http://[fd00:ec2::254]:80').valid).toBe(false);
    expect(validateProxyUrl('ftp://proxy.example.com:21').valid).toBe(false);
  });
});

describe('BaselineParity — OpenAPI 3.1 Spec Export Parity', () => {
  it('keeps docs/openapi.json in sync with buildOpenApiSpec() and package.json version', () => {
    const filePath = path.resolve(process.cwd(), 'docs', 'openapi.json');
    const rawText = fs.readFileSync(filePath, 'utf8');
    expect(rawText).not.toContain('<<<<<<<');

    const diskSpec = JSON.parse(rawText);
    const liveSpec = buildOpenApiSpec();
    expect(diskSpec.info.version).toBe(packageInfo.version);
    expect(diskSpec).toEqual(liveSpec);
  });
});