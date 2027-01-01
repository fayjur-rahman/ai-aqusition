import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FREEMAIL_FALLBACK_NOTE,
  RESEARCH_PAGE_PATHS,
  decodeCloudflareEmail,
  extractEmailsFromHtml,
  findEmailAcrossPages,
  isIgnoredEmail,
} from './emailFinder';

function encodeCloudflareEmail(email: string, key = 0xa5): string {
  let out = key.toString(16).padStart(2, '0');
  for (let i = 0; i < email.length; i++) {
    out += (email.charCodeAt(i) ^ key).toString(16).padStart(2, '0');
  }
  return out;
}

test('ignores placeholder, platform, sentry, and image filename emails', () => {
  const ignored = [
    'info@example.com',
    'sales@sub.example.com',
    'support@shopify.com',
    'mailer@shopifyemail.com',
    'abc123@sentry.io',
    'event@o999.ingest.sentry.io',
    'noreply@sentry.wixpress.com',
    'sentry@store.com',
    'logo@2x.png',
    'hero-banner@3x.webp',
    'icon@1x.jpg',
    'bg@2x.svg',
    'photo@2x.avif',
  ];
  for (const email of ignored) {
    assert.equal(isIgnoredEmail(email), true, `expected ignored: ${email}`);
  }

  assert.equal(isIgnoredEmail('hello@cedarcandle.com'), false);
  assert.equal(isIgnoredEmail('owner@gmail.com'), false);
  assert.equal(isIgnoredEmail('store@outlook.com'), false);
});

test('decodes mailto links and Cloudflare-obfuscated emails', () => {
  const cfPlain = encodeCloudflareEmail('care@cedarcandle.com', 0x42);
  const cfHref = encodeCloudflareEmail('orders@cedarcandle.com', 0x7f);

  assert.equal(decodeCloudflareEmail(cfPlain), 'care@cedarcandle.com');

  const html = `
    <a href="mailto:hello%40cedarcandle.com?subject=Order">Email</a>
    <span class="__cf_email__" data-cfemail="${cfPlain}">[email&#160;protected]</span>
    <a href="/cdn-cgi/l/email-protection#${cfHref}">Orders</a>
    <img src="logo@2x.png" alt="logo@2x.png" />
    <span>support@shopify.com</span>
  `;

  const res = extractEmailsFromHtml(html, 'cedarcandle.com');
  assert.deepEqual(res.domainEmails.sort(), [
    'care@cedarcandle.com',
    'hello@cedarcandle.com',
    'orders@cedarcandle.com',
  ]);
  assert.deepEqual(res.mailtoEmails.sort(), [
    'hello@cedarcandle.com',
    'orders@cedarcandle.com',
  ]);
});

test('checks pages in required order and stops immediately when a domain email is found', async () => {
  const visited: string[] = [];
  const pages: Record<string, { html: string; statusCode: number; ok: boolean }> = {
    'https://shop.test': { html: '<p>Welcome home</p>', statusCode: 200, ok: true },
    'https://shop.test/pages/contact': { html: '<p>No email here</p>', statusCode: 404, ok: false },
    'https://shop.test/pages/contact-us': {
      html: '<p>Reach us at <a href="mailto:team@shop.test">email</a></p>',
      statusCode: 200,
      ok: true,
    },
    'https://shop.test/policies/contact-information': {
      html: '<p>other@shop.test</p>',
      statusCode: 200,
      ok: true,
    },
  };

  const result = await findEmailAcrossPages({
    baseUrl: 'https://shop.test',
    storeDomain: 'shop.test',
    fetchPage: async (url) => {
      visited.push(url);
      return pages[url] || { html: '', statusCode: 404, ok: false };
    },
    stripHtml: (html) => html.replace(/<[^>]+>/g, ' '),
  });

  assert.equal(result.email, 'team@shop.test');
  assert.equal(result.sourcePage, '/pages/contact-us');
  assert.equal(result.isFreemail, false);
  assert.deepEqual(visited, [
    'https://shop.test',
    'https://shop.test/pages/contact',
    'https://shop.test/pages/contact-us',
  ]);
});

test('treats a no-solicitation notice on any fetched page as blocking', async () => {
  const result = await findEmailAcrossPages({
    baseUrl: 'https://shop.test',
    storeDomain: 'shop.test',
    fetchPage: async (url) => {
      if (url.endsWith('/policies/privacy-policy')) {
        return { html: '<p>No unsolicited commercial emails please.</p>', statusCode: 200, ok: true };
      }
      return { html: '<p>No email yet</p>', statusCode: 200, ok: true };
    },
    stripHtml: (html) => html.replace(/<[^>]+>/g, ' '),
  });

  assert.equal(result.noSolicitation, true);
  assert.equal(result.noSolicitationPage, '/policies/privacy-policy');
  assert.equal(result.email, '');
});

test('accepts gmail/yahoo/outlook only in mailto or on contact page, and prefers later domain email', async () => {
  // Plain-text gmail on homepage (not mailto, not contact page) must be ignored
  const plainHome = await findEmailAcrossPages({
    baseUrl: 'https://shop.test',
    storeDomain: 'shop.test',
    fetchPage: async (url) => {
      if (url === 'https://shop.test') {
        return { html: '<p>Mentioned: random@gmail.com</p>', statusCode: 200, ok: true };
      }
      return { html: '', statusCode: 404, ok: false };
    },
    stripHtml: (html) => html.replace(/<[^>]+>/g, ' '),
  });
  assert.equal(plainHome.email, '');

  // mailto gmail on homepage is accepted as freemail fallback
  const mailtoHome = await findEmailAcrossPages({
    baseUrl: 'https://shop.test',
    storeDomain: 'shop.test',
    fetchPage: async (url) => {
      if (url === 'https://shop.test') {
        return { html: '<a href="mailto:owner@gmail.com">Email us</a>', statusCode: 200, ok: true };
      }
      return { html: '', statusCode: 404, ok: false };
    },
    stripHtml: (html) => html.replace(/<[^>]+>/g, ' '),
  });
  assert.equal(mailtoHome.email, 'owner@gmail.com');
  assert.equal(mailtoHome.sourcePage, 'homepage');
  assert.equal(mailtoHome.isFreemail, true);
  assert.ok(mailtoHome.diagnosticMessage.includes(FREEMAIL_FALLBACK_NOTE));

  // Plain-text outlook on /pages/contact is accepted only if no later domain email exists
  const contactFreemail = await findEmailAcrossPages({
    baseUrl: 'https://shop.test',
    storeDomain: 'shop.test',
    fetchPage: async (url) => {
      if (url.endsWith('/pages/contact')) {
        return { html: '<p>Contact: maker@outlook.com</p>', statusCode: 200, ok: true };
      }
      return { html: '', statusCode: 404, ok: false };
    },
    stripHtml: (html) => html.replace(/<[^>]+>/g, ' '),
  });
  assert.equal(contactFreemail.email, 'maker@outlook.com');
  assert.equal(contactFreemail.sourcePage, '/pages/contact');
  assert.equal(contactFreemail.isFreemail, true);

  // Domain email on a later page overrides earlier freemail fallback
  const laterDomain = await findEmailAcrossPages({
    baseUrl: 'https://shop.test',
    storeDomain: 'shop.test',
    fetchPage: async (url) => {
      if (url.endsWith('/pages/contact')) {
        return { html: '<p>Contact: maker@yahoo.com</p>', statusCode: 200, ok: true };
      }
      if (url.endsWith('/policies/privacy-policy')) {
        return { html: '<p>Privacy: legal@shop.test</p>', statusCode: 200, ok: true };
      }
      return { html: '', statusCode: 404, ok: false };
    },
    stripHtml: (html) => html.replace(/<[^>]+>/g, ' '),
  });
  assert.equal(laterDomain.email, 'legal@shop.test');
  assert.equal(laterDomain.sourcePage, '/policies/privacy-policy');
  assert.equal(laterDomain.isFreemail, false);
});

test('diagnostics clearly distinguish unreachable pages (with HTTP status) vs fetched with no email', async () => {
  const blocked = await findEmailAcrossPages({
    baseUrl: 'https://blocked.test',
    storeDomain: 'blocked.test',
    fetchPage: async () => ({ html: '', statusCode: 403, ok: false }),
    stripHtml: (html) => html,
  });
  assert.equal(blocked.fetchedAny, false);
  assert.equal(blocked.fetchedPages.length, RESEARCH_PAGE_PATHS.length);
  assert.ok(blocked.diagnosticMessage.includes('Could not fetch store pages'));
  assert.ok(blocked.diagnosticMessage.includes('HTTP 403'));

  const empty = await findEmailAcrossPages({
    baseUrl: 'https://empty.test',
    storeDomain: 'empty.test',
    fetchPage: async (url) =>
      url === 'https://empty.test'
        ? { html: '<p>No email here, only contact form.</p>', statusCode: 200, ok: true }
        : { html: '', statusCode: 404, ok: false },
    stripHtml: (html) => html.replace(/<[^>]+>/g, ' '),
  });
  assert.equal(empty.fetchedAny, true);
  assert.ok(empty.diagnosticMessage.includes('Fetched 1 of 6 pages but found no matching email'));
  assert.ok(empty.diagnosticMessage.includes('HTTP 200'));
  assert.ok(empty.diagnosticMessage.includes('HTTP 404'));
});
