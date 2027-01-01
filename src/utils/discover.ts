import type { Lead } from '../types.ts';

const FREEMAIL_REGEX = /^(gmail|yahoo|hotmail|outlook|icloud|aol)\./i;

function safeDiscoveryUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

export const EXCLUDED_DISCOVERY_BRANDS = [
  'amazon',
  'etsy',
  'ebay',
  'walmart',
  'facebook',
  'instagram',
  'pinterest',
  'reddit',
  'yelp',
  'youtube',
  'tiktok',
] as const;

const EXCLUDED_BRAND_SET = new Set<string>(EXCLUDED_DISCOVERY_BRANDS);

const MULTI_PART_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'gov.uk',
  'ac.uk',
  'com.au',
  'net.au',
  'org.au',
  'co.nz',
  'org.nz',
  'co.jp',
  'ne.jp',
  'or.jp',
  'co.in',
  'net.in',
  'com.br',
  'com.mx',
  'co.za',
  'com.sg',
  'com.hk',
]);

export const SHOPIFY_MARKER_REGEX = /cdn\.shopify\.com|Shopify\.theme/i;

export interface SerperResultItem {
  title?: string;
  link?: string;
  snippet?: string;
}

export interface DiscoveryCandidate {
  domain: string;
  url: string;
  title: string;
  snippet: string;
}

export interface DiscoveryFilterSummary {
  candidates: DiscoveryCandidate[];
  skipped: {
    invalid: number;
    excluded: number;
    duplicate: number;
    existing: number;
    suppressed: number;
  };
}

export function buildDiscoverQuery(keyword: string): string {
  const cleaned = String(keyword || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return `${cleaned} small business shop USA "powered by Shopify"`;
}

export function extractRootDomain(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  let host = '';
  if (trimmed.includes('@') && !trimmed.includes('://')) {
    const emailDomain = trimmed.split('@')[1] || '';
    host = emailDomain.trim().toLowerCase();
  } else {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      host = parsed.hostname.toLowerCase();
    } catch {
      return '';
    }
  }

  host = host.replace(/\.+$/, '').replace(/^www\./, '');
  if (!host || host === 'localhost' || !host.includes('.')) return '';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) return '';

  const parts = host.split('.').filter(Boolean);
  if (parts.length < 2) return '';

  // Keep distinct store subdomains on *.myshopify.com instead of collapsing them all together.
  if (parts.length >= 3 && parts.slice(-2).join('.') === 'myshopify.com') {
    return parts.slice(-3).join('.');
  }

  if (parts.length >= 3) {
    const lastTwo = parts.slice(-2).join('.');
    if (MULTI_PART_SUFFIXES.has(lastTwo)) {
      return parts.slice(-3).join('.');
    }
  }

  return parts.slice(-2).join('.');
}

function getRegistrableLabel(rootDomain: string): string {
  const parts = rootDomain.toLowerCase().split('.').filter(Boolean);
  if (parts.length < 2) return '';
  if (parts.length >= 3 && MULTI_PART_SUFFIXES.has(parts.slice(-2).join('.'))) {
    return parts[parts.length - 3];
  }
  return parts[0];
}

export function isExcludedDiscoveryDomain(domain: string): boolean {
  const root = extractRootDomain(domain);
  if (!root) return true;
  const label = getRegistrableLabel(root);
  return EXCLUDED_BRAND_SET.has(label);
}

export function hasShopifyMarker(html: string): boolean {
  return SHOPIFY_MARKER_REGEX.test(String(html || ''));
}

export function extractKnownDomains(
  leads: Array<Pick<Lead, 'website' | 'email'>>,
  suppressionEmails: Iterable<string>
): { existingDomains: Set<string>; suppressedDomains: Set<string> } {
  const existingDomains = new Set<string>();
  for (const lead of leads) {
    const siteRoot = extractRootDomain(lead.website || '');
    if (siteRoot) existingDomains.add(siteRoot);

    const email = String(lead.email || '').trim().toLowerCase();
    if (email.includes('@')) {
      const emailHost = email.split('@')[1] || '';
      if (!FREEMAIL_REGEX.test(emailHost)) {
        const emailRoot = extractRootDomain(emailHost);
        if (emailRoot) existingDomains.add(emailRoot);
      }
    }
  }

  const suppressedDomains = new Set<string>();
  for (const entry of suppressionEmails) {
    const email = String(entry || '').trim().toLowerCase();
    if (!email) continue;
    const host = email.includes('@') ? email.split('@')[1] || '' : email;
    if (FREEMAIL_REGEX.test(host)) continue;
    const root = extractRootDomain(host);
    if (root) suppressedDomains.add(root);
  }

  return { existingDomains, suppressedDomains };
}

export function suggestCompanyName(title: string, rootDomain: string): string {
  const raw = String(title || '').trim();
  if (raw) {
    const trimmed = raw
      .split(/\s+(?:\||–|—|-|:)\s+/)[0]
      .trim();
    if (trimmed.length >= 2 && trimmed.length <= 64) {
      return trimmed;
    }
  }
  const base = rootDomain.replace(/\.myshopify\.com$/i, '').split('.')[0] || rootDomain;
  return base
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function filterDiscoveryCandidates(
  results: SerperResultItem[],
  options: {
    existingDomains?: Iterable<string>;
    suppressedDomains?: Iterable<string>;
  } = {}
): DiscoveryFilterSummary {
  const existingSet = new Set<string>();
  if (options.existingDomains) {
    for (const d of options.existingDomains) {
      const root = extractRootDomain(d);
      if (root) existingSet.add(root);
    }
  }

  const suppressedSet = new Set<string>();
  if (options.suppressedDomains) {
    for (const d of options.suppressedDomains) {
      const root = extractRootDomain(d);
      if (root) suppressedSet.add(root);
    }
  }

  const seen = new Set<string>();
  const candidates: DiscoveryCandidate[] = [];
  const skipped = {
    invalid: 0,
    excluded: 0,
    duplicate: 0,
    existing: 0,
    suppressed: 0,
  };

  for (const item of results) {
    const root = extractRootDomain(String(item?.link || ''));
    if (!root) {
      skipped.invalid += 1;
      continue;
    }
    if (isExcludedDiscoveryDomain(root)) {
      skipped.excluded += 1;
      continue;
    }
    if (seen.has(root)) {
      skipped.duplicate += 1;
      continue;
    }
    seen.add(root);

    if (suppressedSet.has(root)) {
      skipped.suppressed += 1;
      continue;
    }
    if (existingSet.has(root)) {
      skipped.existing += 1;
      continue;
    }

    const url = safeDiscoveryUrl(`https://${root}`);
    if (!url) {
      skipped.invalid += 1;
      continue;
    }

    candidates.push({
      domain: root,
      url,
      title: suggestCompanyName(String(item?.title || ''), root),
      snippet: String(item?.snippet || '').trim().slice(0, 220),
    });
  }

  return { candidates, skipped };
}
