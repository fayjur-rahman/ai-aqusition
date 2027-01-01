import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToDateString,
  buildDryRunLogs,
  buildEmailMessage,
  classifyInboxMatch,
  evaluateSequenceQueue,
  extractDomain,
  extractStoreEmail,
  generateAppsScript,
  hasNoSolicitationNotice,
  parseLeadsCsv,
  resolveResearchOutcome,
  safeHttpUrl,
  sanitizeFormulaCell,
  serializeLeadsCsv,
} from './engine';
import type { EngineConfig, InboxMessage, Lead, SuppressionEntry } from '../types';

const TEST_CONFIG: EngineConfig = {
  MY_NAME: 'Alex Rivera',
  POSTAL_ADDRESS: '123 Main St, Austin, TX 78701',
  PORTFOLIO: 'https://alexrivera.example.com',
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
  RESEARCH_LIMIT: 6,
  DAILY_LIMIT: 2,
  REQUIRE_REVIEW: true,
  SEND_ENABLED: false,
  TZ: 'America/New_York',
};

test('sanitizeFormulaCell prefixes spreadsheet formula triggers', () => {
  assert.equal(sanitizeFormulaCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeFormulaCell('+1-555-0100'), "'+1-555-0100");
  assert.equal(sanitizeFormulaCell('-42'), "'-42");
  assert.equal(sanitizeFormulaCell('@mention'), "'@mention");
  assert.equal(sanitizeFormulaCell('Normal Store'), 'Normal Store');
});

test('safeHttpUrl allows http/https and rejects unsafe schemes', () => {
  assert.equal(safeHttpUrl('example.com/'), 'https://example.com');
  assert.equal(safeHttpUrl('http://shop.test/contact/'), 'http://shop.test/contact');
  assert.equal(safeHttpUrl('javascript:alert(1)'), '');
  assert.equal(safeHttpUrl('data:text/html,hi'), '');
});

test('domain, email extraction, and no-solicitation guard match script rules', () => {
  assert.equal(extractDomain('https://www.CedarAndLoom.com/pages/contact'), 'cedarandloom.com');
  const html = 'Contact us at other@agency.net or team@cedarandloom.com for orders.';
  assert.equal(extractStoreEmail(html, 'cedarandloom.com'), 'team@cedarandloom.com');
  assert.equal(extractStoreEmail(html, 'cedarandloom.com', 'OWNER@cedarandloom.com'), 'owner@cedarandloom.com');
  assert.equal(hasNoSolicitationNotice('Please note: no unsolicited commercial emails.'), true);
  assert.equal(hasNoSolicitationNotice('We ship orders within 2 business days.'), false);
});

test('buildEmailMessage renders exact step 0, 1, 2 subjects and footers', () => {
  const lead = {
    company: 'Cedar & Loom',
    first_name: 'Hannah',
    ai_line: 'Your sizing table is split across two pages.',
  };
  const step0 = buildEmailMessage(lead, 0, TEST_CONFIG);
  assert.equal(step0.subject, 'ops help for Cedar & Loom');
  assert.ok(step0.body.includes('Hi Hannah,'));
  assert.ok(step0.body.includes('Your sizing table is split across two pages.'));
  assert.ok(step0.body.includes('Alex Rivera'));
  assert.ok(step0.body.includes('Reply "no" and I will not email again.'));

  const step1 = buildEmailMessage({ ...lead, first_name: '' }, 1, TEST_CONFIG);
  assert.equal(step1.subject, 'one backlog task for Cedar & Loom');
  assert.ok(step1.body.includes('Hi there,'));

  const step2 = buildEmailMessage(lead, 2, TEST_CONFIG);
  assert.equal(step2.subject, 'closing the loop, Cedar & Loom');
});

test('classifyInboxMatch identifies bounces, opt-outs, replies, and respects freemail', () => {
  const inbox: InboxMessage[] = [
    {
      id: '1',
      from: 'mailer-daemon@googlemail.com',
      subject: 'Bounce',
      body: 'Delivery failed to bad@store.com',
      receivedAt: '2027-01-01',
    },
    {
      id: '2',
      from: 'owner@store-two.com',
      subject: 'Re: ops help',
      body: 'No, please unsubscribe me',
      receivedAt: '2027-01-01',
    },
    {
      id: '3',
      from: 'someone@gmail.com',
      subject: 'Unrelated',
      body: 'Hello there',
      receivedAt: '2027-01-01',
    },
  ];

  assert.equal(classifyInboxMatch({ email: 'bad@store.com' }, inbox)?.status, 'BOUNCED');
  assert.equal(classifyInboxMatch({ email: 'sales@store-two.com' }, inbox)?.status, 'UNSUB');
  assert.equal(classifyInboxMatch({ email: 'other@gmail.com' }, inbox), null);
  assert.equal(classifyInboxMatch({ email: 'someone@gmail.com' }, inbox)?.status, 'REPLIED');
});

test('evaluateSequenceQueue enforces follow-up priority, US-only, suppression, due date, and daily limit', () => {
  const today = '2027-01-06';
  const base: Lead = {
    lead_id: '1',
    company: 'Store',
    website: 'https://store.example.com',
    country: 'US',
    first_name: 'Pat',
    email: 'pat@store.example.com',
    status: 'READY',
    ai_line: '',
    step: 0,
    last_sent: '',
    next_due: '',
    notes: '',
  };

  const leads: Lead[] = [
    { ...base, lead_id: 'new-ready', email: 'a@a.example.com', status: 'READY', step: 0 },
    { ...base, lead_id: 'sent1-due', email: 'b@b.example.com', status: 'SENT1', step: 1, next_due: today },
    { ...base, lead_id: 'sent2-due', email: 'c@c.example.com', status: 'SENT2', step: 2, next_due: today },
    { ...base, lead_id: 'sent1-future', email: 'd@d.example.com', status: 'SENT1', step: 1, next_due: addDaysToDateString(today, 2) },
    { ...base, lead_id: 'non-us', email: 'e@e.example.com', country: 'CA', status: 'READY', step: 0 },
    { ...base, lead_id: 'blocked', email: 'stop@f.example.com', status: 'READY', step: 0 },
    { ...base, lead_id: 'done', email: 'g@g.example.com', status: 'SENT3', step: 3 },
  ];

  const suppression: SuppressionEntry[] = [
    { email: 'stop@f.example.com', reason: 'opt-out', date: today },
  ];

  const weekday = evaluateSequenceQueue(leads, suppression, TEST_CONFIG, today, false);
  assert.deepEqual(
    weekday.eligible.map((l) => l.lead_id),
    ['sent2-due', 'sent1-due']
  );

  const weekend = evaluateSequenceQueue(leads, suppression, TEST_CONFIG, today, true);
  assert.equal(weekend.eligible.length, 0);
  assert.equal(weekend.skipped.length, leads.length);
});

test('CSV round-trip preserves leads and sanitizes formulas', () => {
  const leads: Lead[] = [
    {
      lead_id: 'L-1',
      company: 'Acme, Inc.',
      website: 'https://acme.example.com',
      country: 'US',
      first_name: 'Jo',
      email: 'jo@acme.example.com',
      status: 'READY',
      ai_line: 'Clean "hero" copy',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: '=HYPERLINK("bad")',
    },
  ];
  const csv = serializeLeadsCsv(leads);
  assert.ok(csv.includes("'=HYPERLINK"));
  const parsed = parseLeadsCsv(csv);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.leads[0].company, 'Acme, Inc.');
  assert.equal(parsed.leads[0].ai_line, 'Clean "hero" copy');
});

test('generateAppsScript injects configured values safely', () => {
  const script = generateAppsScript({ ...TEST_CONFIG, MY_NAME: "O'Brien Ops", DAILY_LIMIT: 10 });
  assert.ok(script.includes('MY_NAME: "O\'Brien Ops"'));
  assert.ok(script.includes('DAILY_LIMIT: 10'));
  assert.ok(script.includes('GEMINI_MODEL: "gemini-3.5-flash-lite"'));
  assert.ok(script.includes('SEND_ENABLED: false'));
});

test('item 1: buildDryRunLogs only emits DRY_RUN logs and never mutates leads even when SEND_ENABLED is true', () => {
  const lead: Lead = {
    lead_id: 'L-500',
    company: 'Harbor Goods',
    website: 'https://harborgoods.example.com',
    country: 'US',
    first_name: 'Maya',
    email: 'maya@harborgoods.example.com',
    status: 'READY',
    ai_line: 'Your shipping table omits estimated transit days.',
    step: 0,
    last_sent: '',
    next_due: '',
    notes: '',
  };
  const snapshot = structuredClone(lead);
  const cfgWithSendEnabled: EngineConfig = { ...TEST_CONFIG, SEND_ENABLED: true };
  const logs = buildDryRunLogs([lead], cfgWithSendEnabled, '09:30 AM');

  assert.equal(logs.length, 1);
  assert.equal(logs[0].mode, 'DRY_RUN');
  assert.equal(logs[0].step, 1);
  assert.equal(logs[0].subject, 'ops help for Harbor Goods');
  assert.deepEqual(lead, snapshot);
});

test('item 3: resolveResearchOutcome allows READY only when requireReview is false AND Reoon returned safe', () => {
  assert.deepEqual(
    resolveResearchOutcome({
      line: 'Your size guide sits on a separate blog page.',
      requireReview: false,
      reoonVerifiedSafe: true,
    }),
    { ok: true, outcome: 'READY' }
  );

  // Missing REOON_KEY / unverified email must stay REVIEW even when requireReview is false
  assert.deepEqual(
    resolveResearchOutcome({
      line: 'Your size guide sits on a separate blog page.',
      requireReview: false,
      reoonVerifiedSafe: false,
    }),
    { ok: true, outcome: 'REVIEW' }
  );

  assert.deepEqual(
    resolveResearchOutcome({
      line: 'Your size guide sits on a separate blog page.',
      requireReview: true,
      reoonVerifiedSafe: true,
    }),
    { ok: true, outcome: 'REVIEW' }
  );

  assert.deepEqual(
    resolveResearchOutcome({
      line: 'SKIP',
      requireReview: false,
      reoonVerifiedSafe: true,
    }),
    { ok: false, outcome: 'REVIEW' }
  );
});

test('item 6: parseLeadsCsv skips case-insensitive duplicates in leads, in file, and in Suppression', () => {
  const csv = [
    'company,website,country,first_name,email',
    'New Store,https://new.example.com,US,Eva,Eva@New.Example.com',
    'Dup In File,https://dupfile.example.com,US,Eva,eva@new.example.com',
    'Existing Store,https://existing.example.com,US,Sam,SAM@Existing.Example.com',
    'Suppressed Store,https://blocked.example.com,US,Lee,Blocked@Stop.Example.com',
    'Another Valid,https://valid2.example.com,US,Kai,kai@valid2.example.com',
    ',,',
  ].join('\n');

  const result = parseLeadsCsv(csv, {
    existingEmails: ['sam@existing.example.com'],
    suppressedEmails: ['blocked@stop.example.com'],
  });

  assert.equal(result.leads.length, 2);
  assert.deepEqual(
    result.leads.map((l) => l.email),
    ['eva@new.example.com', 'kai@valid2.example.com']
  );
  assert.deepEqual(result.skipped, {
    total: 4,
    duplicatesInFile: 1,
    duplicatesExisting: 1,
    suppressed: 1,
    empty: 1,
  });
  assert.equal(result.errors.length, 4);
});
