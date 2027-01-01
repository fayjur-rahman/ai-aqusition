import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiscoverQuery,
  extractKnownDomains,
  extractRootDomain,
  filterDiscoveryCandidates,
  hasShopifyMarker,
  isExcludedDiscoveryDomain,
} from './discover';

test('buildDiscoverQuery formats keyword with required Shopify USA suffix', () => {
  assert.equal(
    buildDiscoverQuery('  handmade   candles '),
    'handmade candles small business shop USA "powered by Shopify"'
  );
  assert.equal(buildDiscoverQuery('   '), '');
});

test('extractRootDomain normalizes URLs, subdomains, emails, ccTLDs, and myshopify stores', () => {
  assert.equal(extractRootDomain('https://www.shop.CedarCandle.com/products/pine?ref=1'), 'cedarcandle.com');
  assert.equal(extractRootDomain('http://blog.oakgoods.co.uk/about'), 'oakgoods.co.uk');
  assert.equal(extractRootDomain('owner@mail.pinewick.com'), 'pinewick.com');
  assert.equal(extractRootDomain('https://wildmoss.myshopify.com/collections/all'), 'wildmoss.myshopify.com');
  assert.equal(extractRootDomain('https://127.0.0.1/admin'), '');
  assert.equal(extractRootDomain('javascript:alert(1)'), '');
});

test('isExcludedDiscoveryDomain drops all listed marketplaces, social networks, and directories', () => {
  const blocked = [
    'https://www.amazon.com/dp/B001',
    'https://shop.amazon.co.uk/item',
    'https://www.etsy.com/listing/123',
    'https://www.ebay.com/itm/123',
    'https://www.walmart.com/ip/123',
    'https://m.facebook.com/store',
    'https://www.instagram.com/store',
    'https://www.pinterest.com/pin/1',
    'https://old.reddit.com/r/candles',
    'https://www.yelp.com/biz/candle-co',
    'https://www.youtube.com/watch?v=1',
    'https://www.tiktok.com/@candles',
  ];
  for (const url of blocked) {
    assert.equal(isExcludedDiscoveryDomain(url), true, `expected excluded: ${url}`);
  }

  // Lookalike legitimate brands should not be excluded
  assert.equal(isExcludedDiscoveryDomain('https://amazonitejewelry.com'), false);
  assert.equal(isExcludedDiscoveryDomain('https://myetsycraft.com'), false);
  assert.equal(isExcludedDiscoveryDomain('https://wildmoss.myshopify.com'), false);
});

test('hasShopifyMarker detects cdn.shopify.com and Shopify.theme markers', () => {
  assert.equal(hasShopifyMarker('<script src="https://cdn.shopify.com/s/files/app.js"></script>'), true);
  assert.equal(hasShopifyMarker('<script>window.Shopify.theme = { name: "Dawn" };</script>'), true);
  assert.equal(hasShopifyMarker('<html><body>Just a static HTML page.</body></html>'), false);
});

test('extractKnownDomains gathers lead websites, non-freemail lead emails, and suppression domains', () => {
  const { existingDomains, suppressedDomains } = extractKnownDomains(
    [
      { website: 'https://www.amberwick.com/pages/about', email: '' },
      { website: '', email: 'hello@shop.oakcandle.com' },
      { website: '', email: 'owner@gmail.com' },
    ],
    ['stop@blockedwax.com', 'person@yahoo.com', 'sales@mail.donotemail.co.uk']
  );

  assert.deepEqual([...existingDomains].sort(), ['amberwick.com', 'oakcandle.com']);
  assert.deepEqual([...suppressedDomains].sort(), ['blockedwax.com', 'donotemail.co.uk']);
});

test('filterDiscoveryCandidates dedupes root domains and skips excluded, existing, and suppressed domains', () => {
  const result = filterDiscoveryCandidates(
    [
      { title: 'Cedar Wax | Handmade Candles', link: 'https://www.cedarwax.com/collections/all', snippet: 'Soy candles' },
      { title: 'Cedar Wax Contact', link: 'https://shop.cedarwax.com/pages/contact', snippet: 'Contact page' },
      { title: 'Amazon Listing', link: 'https://www.amazon.com/candles', snippet: 'Marketplace' },
      { title: 'Etsy Shop', link: 'https://www.etsy.com/shop/wax', snippet: 'Marketplace' },
      { title: 'Existing Store', link: 'https://store.existingwax.com', snippet: 'Already saved' },
      { title: 'Blocked Store', link: 'https://www.blockedwax.com', snippet: 'In suppression' },
      { title: 'Wild Moss', link: 'https://wildmoss.myshopify.com', snippet: 'Small batch' },
      { title: 'Second MyShopify', link: 'https://sunloom.myshopify.com', snippet: 'Hand-poured' },
      { title: 'Bad Link', link: 'not a valid url', snippet: '' },
    ],
    {
      existingDomains: ['existingwax.com'],
      suppressedDomains: ['blockedwax.com'],
    }
  );

  assert.deepEqual(
    result.candidates.map((c) => c.domain),
    ['cedarwax.com', 'wildmoss.myshopify.com', 'sunloom.myshopify.com']
  );
  assert.equal(result.candidates[0].title, 'Cedar Wax');
  assert.equal(result.candidates[0].url, 'https://cedarwax.com');
  assert.deepEqual(result.skipped, {
    invalid: 1,
    excluded: 2,
    duplicate: 1,
    existing: 1,
    suppressed: 1,
  });
});
