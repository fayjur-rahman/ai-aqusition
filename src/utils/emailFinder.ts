export const RESEARCH_PAGE_PATHS = [
  '/',
  '/pages/contact',
  '/pages/contact-us',
  '/policies/contact-information',
  '/policies/privacy-policy',
  '/pages/about-us',
] as const;

export const CONTACT_PAGE_PATHS = new Set<string>([
  '/pages/contact',
  '/pages/contact-us',
  '/policies/contact-information',
]);

export const FREEMAIL_FALLBACK_NOTE = 'freemail address - check manually';

const EMAIL_EXTRACT_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const MAILTO_REGEX = /mailto:([^\s"'<>#?]+)/gi;
const CF_DATA_ATTR_REGEX = /data-cfemail\s*=\s*["']([0-9a-fA-F]{4,})["']/gi;
const CF_HREF_REGEX = /\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]{4,})/gi;
const NO_SOLICIT_REGEX =
  /no solicitation|no unsolicited|will not (give|sell|transfer)[^.]{0,60}address/i;

const FREEMAIL_FALLBACK_DOMAIN_REGEX = /^(gmail|yahoo|outlook)\./i;

const PLACEHOLDER_OR_PLATFORM_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'shopify.com',
  'shopifyemail.com',
  'sentry.io',
]);

const ASSET_EXTENSION_REGEX =
  /\.(png|jpe?g|gif|webp|svg|avif|ico|bmp|tiff?|heic|css|js|mjs|woff2?|ttf|eot|json|xml)$/i;

export function formatPageLabel(pagePath: string): string {
  return pagePath === '/' ? 'homepage' : pagePath;
}

export function isContactPagePath(pagePath: string): boolean {
  return CONTACT_PAGE_PATHS.has(pagePath);
}

export function hasNoSolicitationNotice(text: string): boolean {
  return NO_SOLICIT_REGEX.test(String(text || ''));
}

export function normalizeStoreDomain(site: string): string {
  return String(site || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
    .split('?')[0]
    .split('#')[0]
    .split(':')[0]
    .toLowerCase();
}

export function decodeCloudflareEmail(hex: string): string {
  const cleaned = String(hex || '').trim();
  if (!/^[0-9a-fA-F]+$/.test(cleaned) || cleaned.length < 4 || cleaned.length % 2 !== 0) {
    return '';
  }
  const key = parseInt(cleaned.slice(0, 2), 16);
  let out = '';
  for (let i = 2; i < cleaned.length; i += 2) {
    const code = parseInt(cleaned.slice(i, i + 2), 16) ^ key;
    out += String.fromCharCode(code);
  }
  return out;
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&commat;/gi, '@')
    .replace(/&period;/gi, '.');
}

function safeDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function isIgnoredEmail(rawEmail: string): boolean {
  const email = String(rawEmail || '').trim().toLowerCase();
  const atIdx = email.indexOf('@');
  if (atIdx <= 0 || atIdx !== email.lastIndexOf('@')) return true;

  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1).replace(/\.+$/, '');
  if (!local || local.length > 64 || !domain || !domain.includes('.')) return true;

  const tld = domain.split('.').pop() || '';
  if (tld.length < 2 || !/^[a-z]+$/.test(tld)) return true;

  if (ASSET_EXTENSION_REGEX.test(domain)) return true;

  if (
    PLACEHOLDER_OR_PLATFORM_DOMAINS.has(domain) ||
    domain.endsWith('.example.com') ||
    domain.endsWith('.example.org') ||
    domain.endsWith('.example.net') ||
    domain.endsWith('.shopify.com') ||
    domain.endsWith('.shopifyemail.com') ||
    domain.endsWith('.sentry.io')
  ) {
    return true;
  }

  if (domain.includes('sentry') || local === 'sentry') {
    return true;
  }

  return false;
}

export function isAllowedFreemailFallback(email: string): boolean {
  const atIdx = email.lastIndexOf('@');
  if (atIdx === -1) return false;
  const domain = email.slice(atIdx + 1).toLowerCase();
  return FREEMAIL_FALLBACK_DOMAIN_REGEX.test(domain);
}

export function isDomainMatchEmail(email: string, storeDomain: string): boolean {
  const normalizedStore = normalizeStoreDomain(storeDomain);
  if (!normalizedStore) return false;
  const atIdx = email.lastIndexOf('@');
  if (atIdx === -1) return false;
  const emailDomain = email.slice(atIdx + 1).toLowerCase();
  return emailDomain === normalizedStore || emailDomain.endsWith(`.${normalizedStore}`);
}

export interface PageEmailsResult {
  domainEmails: string[];
  freemailCandidates: string[];
  mailtoEmails: string[];
  allValidEmails: string[];
}

export function extractEmailsFromHtml(html: string, storeDomain: string): PageEmailsResult {
  const rawHtml = String(html || '');
  const mailtoSet = new Set<string>();
  const allValidSet = new Set<string>();

  const addEmail = (candidate: string, fromMailto = false) => {
    const email = candidate.trim().toLowerCase().replace(/[.,;:!?)]+$/, '');
    if (isIgnoredEmail(email)) return;
    allValidSet.add(email);
    if (fromMailto) mailtoSet.add(email);
  };

  const scanText = (text: string, fromMailto = false) => {
    const matches = text.match(EMAIL_EXTRACT_REGEX) || [];
    for (const m of matches) {
      addEmail(m, fromMailto);
    }
  };

  // 1. Decode mailto: links (URL-encoded and basic HTML entities)
  for (const match of rawHtml.matchAll(MAILTO_REGEX)) {
    const decoded = decodeBasicEntities(safeDecodeUriComponent(match[1] || ''));
    scanText(decoded, true);
  }

  // 2. Decode Cloudflare-obfuscated emails (data-cfemail and /cdn-cgi/l/email-protection#)
  for (const match of rawHtml.matchAll(CF_DATA_ATTR_REGEX)) {
    const decoded = decodeCloudflareEmail(match[1] || '');
    if (decoded) scanText(decoded, false);
  }
  for (const match of rawHtml.matchAll(CF_HREF_REGEX)) {
    const decoded = decodeCloudflareEmail(match[1] || '');
    if (decoded) scanText(decoded, true);
  }

  // 3. Scan visible/plain HTML content after decoding basic entities
  scanText(decodeBasicEntities(rawHtml), false);

  const allValidEmails = Array.from(allValidSet);
  const mailtoEmails = Array.from(mailtoSet);
  const domainEmails = allValidEmails.filter((e) => isDomainMatchEmail(e, storeDomain));
  const freemailCandidates = allValidEmails.filter((e) => isAllowedFreemailFallback(e));

  return {
    domainEmails,
    freemailCandidates,
    mailtoEmails,
    allValidEmails,
  };
}

export interface PageFetchOutcome {
  path: string;
  html: string;
  statusCode: number;
  ok: boolean;
  error?: string;
}

export interface MultiPageEmailLookupResult {
  email: string;
  sourcePage: string;
  isFreemail: boolean;
  noSolicitation: boolean;
  noSolicitationPage: string;
  fetchedPages: Array<{ path: string; statusCode: number; ok: boolean; error?: string }>;
  combinedHtml: string;
  fetchedAny: boolean;
  diagnosticMessage: string;
}

function formatFetchStatusSummary(
  pages: Array<{ path: string; statusCode: number; ok: boolean; error?: string }>
): string {
  return pages
    .map((p) => {
      const label = formatPageLabel(p.path);
      if (p.statusCode > 0) return `${label}: HTTP ${p.statusCode}`;
      return `${label}: ${p.error || 'unreachable'}`;
    })
    .join(', ');
}

export async function findEmailAcrossPages(params: {
  baseUrl: string;
  storeDomain: string;
  fetchPage: (url: string) => Promise<{ html: string; statusCode: number; ok: boolean; error?: string }>;
  stripHtml: (html: string) => string;
  existingEmail?: string;
  pagePaths?: readonly string[];
}): Promise<MultiPageEmailLookupResult> {
  const base = params.baseUrl.replace(/\/$/, '');
  const paths = params.pagePaths || RESEARCH_PAGE_PATHS;
  const fetchedPages: Array<{ path: string; statusCode: number; ok: boolean; error?: string }> = [];
  const htmlParts: string[] = [];

  let freemailFallback: { email: string; pageLabel: string } | null = null;
  let noSolicitation = false;
  let noSolicitationPage = '';

  for (const pagePath of paths) {
    const url = pagePath === '/' ? base : `${base}${pagePath}`;
    const res = await params.fetchPage(url);
    fetchedPages.push({
      path: pagePath,
      statusCode: res.statusCode,
      ok: res.ok,
      error: res.error,
    });

    if (!res.ok || !res.html) {
      continue;
    }

    htmlParts.push(res.html);
    const pageLabel = formatPageLabel(pagePath);
    const plainText = params.stripHtml(res.html);

    if (hasNoSolicitationNotice(plainText)) {
      noSolicitation = true;
      noSolicitationPage = pageLabel;
      break;
    }

    const extracted = extractEmailsFromHtml(res.html, params.storeDomain);

    if (extracted.domainEmails.length > 0) {
      const email = extracted.domainEmails[0];
      return {
        email,
        sourcePage: pageLabel,
        isFreemail: false,
        noSolicitation: false,
        noSolicitationPage: '',
        fetchedPages,
        combinedHtml: htmlParts.join(' '),
        fetchedAny: true,
        diagnosticMessage: `Found ${email} on ${pageLabel}.`,
      };
    }

    if (!freemailFallback && extracted.freemailCandidates.length > 0) {
      const isContact = isContactPagePath(pagePath);
      const mailtoSet = new Set(extracted.mailtoEmails);
      const qualifying = extracted.freemailCandidates.find(
        (candidate) => isContact || mailtoSet.has(candidate)
      );
      if (qualifying) {
        freemailFallback = { email: qualifying, pageLabel };
      }
    }
  }

  const fetchedAny = fetchedPages.some((p) => p.ok);

  if (noSolicitation) {
    return {
      email: '',
      sourcePage: noSolicitationPage,
      isFreemail: false,
      noSolicitation: true,
      noSolicitationPage,
      fetchedPages,
      combinedHtml: htmlParts.join(' '),
      fetchedAny,
      diagnosticMessage: `No-solicitation notice found on ${noSolicitationPage}.`,
    };
  }

  const existing = String(params.existingEmail || '').trim().toLowerCase();
  if (existing && !isIgnoredEmail(existing)) {
    const isFreemail = isAllowedFreemailFallback(existing);
    return {
      email: existing,
      sourcePage: 'existing lead',
      isFreemail,
      noSolicitation: false,
      noSolicitationPage: '',
      fetchedPages,
      combinedHtml: htmlParts.join(' '),
      fetchedAny,
      diagnosticMessage: isFreemail
        ? `Using existing freemail ${existing} (${FREEMAIL_FALLBACK_NOTE}).`
        : `Using existing email ${existing}.`,
    };
  }

  if (freemailFallback) {
    return {
      email: freemailFallback.email,
      sourcePage: freemailFallback.pageLabel,
      isFreemail: true,
      noSolicitation: false,
      noSolicitationPage: '',
      fetchedPages,
      combinedHtml: htmlParts.join(' '),
      fetchedAny,
      diagnosticMessage: `Found ${freemailFallback.email} on ${freemailFallback.pageLabel} (${FREEMAIL_FALLBACK_NOTE}).`,
    };
  }

  const statusSummary = formatFetchStatusSummary(fetchedPages);
  const okCount = fetchedPages.filter((p) => p.ok).length;

  return {
    email: '',
    sourcePage: '',
    isFreemail: false,
    noSolicitation: false,
    noSolicitationPage: '',
    fetchedPages,
    combinedHtml: htmlParts.join(' '),
    fetchedAny,
    diagnosticMessage: fetchedAny
      ? `Fetched ${okCount} of ${fetchedPages.length} pages but found no matching email (${statusSummary}).`
      : `Could not fetch store pages (${statusSummary}).`,
  };
}
