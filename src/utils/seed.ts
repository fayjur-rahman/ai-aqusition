import type { EngineConfig, InboxMessage, Lead, SuppressionEntry } from '../types';
import { addDaysToDateString, formatDateInTz } from './engine';

export const DEFAULT_CONFIG: EngineConfig = {
  MY_NAME: 'YOUR NAME',
  POSTAL_ADDRESS: 'YOUR POSTAL ADDRESS',
  PORTFOLIO: 'YOUR PORTFOLIO LINK',
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
  RESEARCH_LIMIT: 8,
  DAILY_LIMIT: 5,
  REQUIRE_REVIEW: true,
  SEND_ENABLED: false,
  TZ: 'America/New_York',
};

export function createSeedLeads(today: string = formatDateInTz(new Date(), 'America/New_York')): Lead[] {
  const threeDaysAgo = addDaysToDateString(today, -3);
  const fiveDaysAgo = addDaysToDateString(today, -5);
  const twoDaysAhead = addDaysToDateString(today, 2);

  return [
    {
      lead_id: 'L-101',
      company: 'Cedar & Loom Home',
      website: 'https://cedarandloom.example.com',
      country: 'US',
      first_name: 'Hannah',
      email: 'hannah@cedarandloom.example.com',
      status: 'READY',
      ai_line:
        'Your bedding catalog splits duvet inserts and covers across separate seasonal collections without bundled sizing notes.',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: 'verify: safe',
    },
    {
      lead_id: 'L-102',
      company: 'Kestrel Coffee Gear',
      website: 'https://kestrelgear.example.com',
      country: 'US',
      first_name: 'David',
      email: 'ops@kestrelgear.example.com',
      status: 'SENT1',
      ai_line:
        'Several grinder replacement burr pages list stock as backordered without estimated restock windows or SKU filters.',
      step: 1,
      last_sent: threeDaysAgo,
      next_due: today,
      notes: 'Follow-up due today',
    },
    {
      lead_id: 'L-103',
      company: 'Alder Trail Goods',
      website: 'https://aldertrail.example.com',
      country: 'US',
      first_name: 'Megan',
      email: 'support@aldertrail.example.com',
      status: 'SENT2',
      ai_line:
        'Your pack sizing chart is nested inside an FAQ accordion instead of appearing on each product listing.',
      step: 2,
      last_sent: fiveDaysAgo,
      next_due: today,
      notes: 'Final touch due today',
    },
    {
      lead_id: 'L-104',
      company: 'Northbound Apothecary',
      website: 'https://northboundshop.example.com',
      country: 'US',
      first_name: 'Rachel',
      email: 'hello@northboundshop.example.com',
      status: 'REVIEW',
      ai_line:
        'Your refill pouch listings repeat full starter-kit copy, which makes variant selection slower on mobile.',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: 'verify: safe',
    },
    {
      lead_id: 'L-105',
      company: 'Harbor Tableware Co.',
      website: 'https://harbortableware.example.com',
      country: 'US',
      first_name: 'Sam',
      email: 'orders@harbortableware.example.com',
      status: 'REVIEW',
      ai_line:
        'Care instructions appear on ceramic mug pages but are missing from matching serving bowls and plates.',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: 'verify: safe',
    },
    {
      lead_id: 'L-106',
      company: 'Bramble Kitchen Supply',
      website: 'https://bramblekitchen.example.com',
      country: 'US',
      first_name: '',
      email: '',
      status: 'NEW',
      ai_line: '',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: 'Queued for research',
    },
    {
      lead_id: 'L-107',
      company: 'Saltwater Linen',
      website: 'https://saltwaterlinen.example.com',
      country: 'US',
      first_name: 'Claire',
      email: 'claire@saltwaterlinen.example.com',
      status: 'READY',
      ai_line:
        'You offer custom tablecloth lengths via contact email instead of structured SKU variants on the collection page.',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: 'verify: safe',
    },
    {
      lead_id: 'L-108',
      company: 'Thistle Garden Tools',
      website: 'https://thistlegarden.example.com',
      country: 'US',
      first_name: 'Tom',
      email: 'tom@thistlegarden.example.com',
      status: 'SENT1',
      ai_line:
        'Replacement handle SKUs are listed without links back to their matching pruning shears.',
      step: 1,
      last_sent: today,
      next_due: twoDaysAhead,
      notes: 'Waiting for next due date',
    },
    {
      lead_id: 'L-109',
      company: 'Maple & Brass Studio',
      website: 'https://maplebrass.example.com',
      country: 'CA',
      first_name: 'Liam',
      email: 'info@maplebrass.example.com',
      status: 'READY',
      ai_line:
        'Cabinet pull finish swatches use different naming across the kitchen and bath collections.',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: 'Non-US store (held by country guard)',
    },
    {
      lead_id: 'L-110',
      company: 'Redwood Cycle Works',
      website: 'https://redwoodcycle.example.com',
      country: 'US',
      first_name: 'Elena',
      email: 'elena@redwoodcycle.example.com',
      status: 'REPLIED',
      ai_line:
        'Touring pannier listings show capacity in liters but omit rack-rail compatibility notes.',
      step: 1,
      last_sent: fiveDaysAgo,
      next_due: '',
      notes: 'Interested in 2-hour listing cleanup trial',
    },
    {
      lead_id: 'L-111',
      company: 'Cinder Ceramics',
      website: 'https://cinderceramics.example.com',
      country: 'US',
      first_name: 'Paul',
      email: 'bounced@cinderceramics.example.com',
      status: 'BOUNCED',
      ai_line: '',
      step: 1,
      last_sent: fiveDaysAgo,
      next_due: '',
      notes: 'Address rejected by mail server',
    },
    {
      lead_id: 'L-112',
      company: 'Birchwood Pet Co.',
      website: 'https://birchwoodpet.example.com',
      country: 'US',
      first_name: 'Nina',
      email: 'sales@birchwoodpet.example.com',
      status: 'NO_EMAIL',
      ai_line: '',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: 'No solicitation notice detected',
    },
  ];
}

export function createSeedSuppression(
  today: string = formatDateInTz(new Date(), 'America/New_York')
): SuppressionEntry[] {
  return [
    {
      email: 'bounced@cinderceramics.example.com',
      reason: 'bounce',
      date: addDaysToDateString(today, -4),
    },
    {
      email: 'do-not-email@oldlead.example.com',
      reason: 'opt-out',
      date: addDaysToDateString(today, -9),
    },
  ];
}

export function createSampleInboxMessages(
  today: string = formatDateInTz(new Date(), 'America/New_York')
): InboxMessage[] {
  return [
    {
      id: 'msg-1',
      from: 'mailer-daemon@googlemail.com',
      subject: 'Delivery Status Notification (Failure)',
      body: 'Address not found. Your message could not be delivered to bounced@cinderceramics.example.com.',
      receivedAt: today,
    },
    {
      id: 'msg-2',
      from: 'elena@redwoodcycle.example.com',
      subject: 'Re: ops help for Redwood Cycle Works',
      body: 'Yes, a quick 2-hour trial cleaning up our pannier listings would be great. Send over your availability.',
      receivedAt: today,
    },
    {
      id: 'msg-3',
      from: 'hannah@cedarandloom.example.com',
      subject: 'Re: ops help for Cedar & Loom Home',
      body: 'No thanks, please remove us from your list.',
      receivedAt: today,
    },
  ];
}
