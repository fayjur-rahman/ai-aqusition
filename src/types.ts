export type LeadStatus =
  | 'NEW'
  | 'NO_EMAIL'
  | 'INVALID'
  | 'REVIEW'
  | 'READY'
  | 'SENT1'
  | 'SENT2'
  | 'SENT3'
  | 'REPLIED'
  | 'BOUNCED'
  | 'UNSUB';

export const LEAD_COLS = [
  'lead_id',
  'company',
  'website',
  'country',
  'first_name',
  'email',
  'status',
  'ai_line',
  'step',
  'last_sent',
  'next_due',
  'notes',
] as const;

export const LEAD_STATUS_ORDER: LeadStatus[] = [
  'NEW',
  'REVIEW',
  'READY',
  'SENT1',
  'SENT2',
  'SENT3',
  'REPLIED',
  'NO_EMAIL',
  'INVALID',
  'BOUNCED',
  'UNSUB',
];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  NEW: 'New',
  NO_EMAIL: 'No email',
  INVALID: 'Invalid',
  REVIEW: 'Review',
  READY: 'Ready',
  SENT1: 'Sent 1',
  SENT2: 'Sent 2',
  SENT3: 'Sent 3',
  REPLIED: 'Replied',
  BOUNCED: 'Bounced',
  UNSUB: 'Unsub',
};

export interface Lead {
  lead_id: string;
  company: string;
  website: string;
  country: string;
  first_name: string;
  email: string;
  status: LeadStatus;
  ai_line: string;
  step: number;
  last_sent: string;
  next_due: string;
  notes: string;
}

export interface SuppressionEntry {
  email: string;
  reason: string;
  date: string;
}

export interface EngineConfig {
  MY_NAME: string;
  POSTAL_ADDRESS: string;
  PORTFOLIO: string;
  GEMINI_MODEL: string;
  RESEARCH_LIMIT: number;
  DAILY_LIMIT: number;
  REQUIRE_REVIEW: boolean;
  SEND_ENABLED: boolean;
  TZ: string;
}

export interface SendLogEntry {
  id: string;
  timestamp: string;
  lead_id: string;
  company: string;
  email: string;
  step: number;
  mode: 'DRY_RUN' | 'QUEUED';
  subject: string;
  body: string;
}

export interface ResearchLogEntry {
  lead_id: string;
  company: string;
  website: string;
  outcome: LeadStatus | 'ERROR' | 'RETRY';
  email: string;
  source?: string;
  verification: string;
  ai_line: string;
  message: string;
  timestamp: string;
}

export interface InboxMessage {
  id: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: string;
}

export interface ServerIntegrationStatus {
  geminiConfigured: boolean;
  reoonConfigured: boolean;
  appPasswordRequired: boolean;
}

export type ActiveView = 'leads' | 'research' | 'sequence' | 'suppression' | 'settings';
