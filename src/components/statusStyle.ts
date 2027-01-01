import type { LeadStatus } from '../types';

export const STATUS_TEXT_CLASS: Record<LeadStatus, string> = {
  NEW: 'text-slate-600 font-medium',
  NO_EMAIL: 'text-slate-500 font-normal',
  INVALID: 'text-red-700 font-medium',
  REVIEW: 'text-amber-700 font-medium',
  READY: 'text-teal-700 font-semibold',
  SENT1: 'text-blue-700 font-medium',
  SENT2: 'text-blue-700 font-medium',
  SENT3: 'text-indigo-700 font-medium',
  REPLIED: 'text-emerald-700 font-semibold',
  BOUNCED: 'text-red-700 font-medium',
  UNSUB: 'text-red-700 font-medium',
};
