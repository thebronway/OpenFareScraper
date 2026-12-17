const DEFAULT_CHROMIUM_FULL_VERSION = '156.0.8078.4';
const SEMVER_VERSION_REGEX = /^(\d+)\.\d+\.\d+\.\d+$/;

export interface ChromiumClientHintsBrand {
  brand: string;
  version: string;
}

export interface ChromiumIdentity {
  majorVersion: string;
  fullVersion: string;
  userAgent: string;
  acceptLanguage: string;
  platform: string;
  userAgentMetadata: {
    brands: ChromiumClientHintsBrand[];
    fullVersionList: ChromiumClientHintsBrand[];
    fullVersion: string;
    platform: string;
    platformVersion: string;
    architecture: string;
    model: string;
    mobile: boolean;
    bitness: string;
    wow64: boolean;
  };
}

export function resolveChromiumIdentity(
  rawBrowserVersion?: string | null
): ChromiumIdentity {
  const cleaned = (rawBrowserVersion ?? '').trim();
  const match = cleaned.match(SEMVER_VERSION_REGEX);
  const fullVersion = match ? cleaned : DEFAULT_CHROMIUM_FULL_VERSION;
  const majorVersion = match
    ? match[1]
    : DEFAULT_CHROMIUM_FULL_VERSION.split('.')[0];

  const userAgent = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${majorVersion}.0.0.0 Safari/537.36`;

  return {
    majorVersion,
    fullVersion,
    userAgent,
    acceptLanguage: 'en-US,en;q=0.9',
    platform: 'Linux x86_64',
    userAgentMetadata: {
      brands: [
        { brand: 'Chromium', version: majorVersion },
        { brand: 'Google Chrome', version: majorVersion },
        { brand: 'Not?A_Brand', version: '99' },
      ],
      fullVersionList: [
        { brand: 'Chromium', version: fullVersion },
        { brand: 'Google Chrome', version: fullVersion },
        { brand: 'Not?A_Brand', version: '99.0.0.0' },
      ],
      fullVersion,
      platform: 'Linux',
      platformVersion: '6.1.0',
      architecture: 'x86',
      model: '',
      mobile: false,
      bitness: '64',
      wow64: false,
    },
  };
}