import { describe, expect, it } from 'vitest';
import { sessionViewSchema } from '@/lib/api/voice-api';
import {
  AUDIO_FAILED_NOTICE,
  FAULT_COPY,
  FAULT_COPY_BY_LANGUAGE,
  HEARD_NOTHING_NOTICE,
  MIC_DENIED_NOTICE,
  MIC_UNAVAILABLE_NOTICE,
  NOTICE_COPY,
  RECORD_FAILED_NOTICE,
  REPEATED_REPLY_NOTICE,
  STALE_NOTICE,
  faultCopy,
  initialUi,
  micNotice,
  noticeCopy,
} from '@/hooks/voice-session-state';

const BASE_VIEW = {
  sessionId: '5f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f',
  state: 'AwaitingConfirmation',
  version: 2,
  language: 'hi-IN',
  transcript: 'Ramesh ko 450',
  reply: { text: 'Ramesh का 800 रुपये बाकी है। 450 रुपये जोड़ने पर कुल 1,250 रुपये होगा। जोड़ दूं?' },
  audio: null,
  committedTransactionId: null,
  listenAfterSpeak: true,
};

describe('sessionViewSchema draft contract', () => {
  it('accepts null and valid existing/new customer drafts while stripping private fields', () => {
    const withNull = sessionViewSchema.parse({ ...BASE_VIEW, state: 'Listening', draft: null });
    expect(withNull.draft).toBeNull();

    const withExisting = sessionViewSchema.parse({
      ...BASE_VIEW,
      draft: {
        customerName: 'Ramesh',
        amountPaise: 45000,
        priorBalancePaise: 80000,
        isNewCustomer: false,
        customerId: 'must-be-stripped',
        idempotencyKey: 'must-be-stripped',
      },
    });
    expect(withExisting.draft).toEqual({
      customerName: 'Ramesh',
      amountPaise: 45000,
      priorBalancePaise: 80000,
      isNewCustomer: false,
    });

    const withNew = sessionViewSchema.parse({
      ...BASE_VIEW,
      draft: { customerName: 'Mohan', amountPaise: 10000, priorBalancePaise: null, isNewCustomer: true },
    });
    expect(withNew.draft).toEqual({
      customerName: 'Mohan',
      amountPaise: 10000,
      priorBalancePaise: null,
      isNewCustomer: true,
    });
  });

  it('rejects malformed drafts', () => {
    expect(sessionViewSchema.safeParse({
      ...BASE_VIEW,
      draft: { customerName: '', amountPaise: 100, priorBalancePaise: null, isNewCustomer: true },
    }).success).toBe(false);
    expect(sessionViewSchema.safeParse({
      ...BASE_VIEW,
      draft: { customerName: 'Ramesh', amountPaise: 0, priorBalancePaise: null, isNewCustomer: false },
    }).success).toBe(false);
    expect(sessionViewSchema.safeParse({
      ...BASE_VIEW,
      draft: { customerName: 'Ramesh', amountPaise: 12.5, priorBalancePaise: null, isNewCustomer: false },
    }).success).toBe(false);
  });
});

describe('localized notices and faults', () => {
  it('preserves English constants and initializes draft as null', () => {
    expect(MIC_DENIED_NOTICE).toBe(NOTICE_COPY['en-IN'].micDenied);
    expect(MIC_UNAVAILABLE_NOTICE).toBe(NOTICE_COPY['en-IN'].micUnavailable);
    expect(STALE_NOTICE).toBe(NOTICE_COPY['en-IN'].stale);
    expect(HEARD_NOTHING_NOTICE).toBe(NOTICE_COPY['en-IN'].heardNothing);
    expect(REPEATED_REPLY_NOTICE).toBe(NOTICE_COPY['en-IN'].repeatedReply);
    expect(RECORD_FAILED_NOTICE).toBe(NOTICE_COPY['en-IN'].recordFailed);
    expect(AUDIO_FAILED_NOTICE).toBe(NOTICE_COPY['en-IN'].audioFailed);
    expect(FAULT_COPY).toBe(FAULT_COPY_BY_LANGUAGE['en-IN']);
    expect(initialUi('hi-IN').draft).toBeNull();
  });

  it('provides non-empty localized copy and matching actions across all languages', () => {
    const noticeKeys = Object.keys(NOTICE_COPY['en-IN']) as (keyof typeof NOTICE_COPY['en-IN'])[];
    const faultKeys = Object.keys(FAULT_COPY_BY_LANGUAGE['en-IN']) as (keyof typeof FAULT_COPY_BY_LANGUAGE['en-IN'])[];
    for (const lang of ['hi-IN', 'te-IN', 'en-IN'] as const) {
      for (const key of noticeKeys) {
        expect(noticeCopy(lang)[key].length).toBeGreaterThan(0);
      }
      for (const key of faultKeys) {
        expect(faultCopy(key, lang).message.length).toBeGreaterThan(0);
        expect(faultCopy(key, lang).action).toBe(FAULT_COPY_BY_LANGUAGE['en-IN'][key].action);
      }
      expect(micNotice('denied', lang)).toBe(noticeCopy(lang).micDenied);
      expect(micNotice('unavailable', lang)).toBe(noticeCopy(lang).micUnavailable);
    }
    expect(noticeCopy('hi-IN').heardNothing).not.toBe(noticeCopy('en-IN').heardNothing);
    expect(noticeCopy('te-IN').heardNothing).not.toBe(noticeCopy('en-IN').heardNothing);
    expect(faultCopy('network', 'hi-IN').message).not.toBe(faultCopy('network', 'en-IN').message);
    expect(faultCopy('network', 'te-IN').message).not.toBe(faultCopy('network', 'en-IN').message);
  });
});
