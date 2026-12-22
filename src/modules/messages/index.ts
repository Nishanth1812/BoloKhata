import type { MessageKey } from '@/modules/conversation';

type Language = 'hi-IN' | 'te-IN' | 'en-IN';
type Params = Record<string, unknown>;
type Template = (p: Params) => string;

export function formatSpokenAmount(paise: number, language: Language): string {
  if (!Number.isSafeInteger(paise) || paise < 0) throw new RangeError('Invalid amount');
  const rupees = Math.floor(paise / 100);
  const remainder = paise % 100;
  const units = {
    'hi-IN': ['रुपया', 'रुपये', 'पैसा', 'पैसे'],
    'te-IN': ['రూపాయి', 'రూపాయలు', 'పైసా', 'పైసలు'],
    'en-IN': ['rupee', 'rupees', 'paisa', 'paise'],
  }[language];
  return `${rupees.toLocaleString('en-IN')} ${units[rupees === 1 ? 0 : 1]}${remainder ? ` ${remainder} ${units[remainder === 1 ? 2 : 3]}` : ''}`;
}

/** The integration layer must catch this and ask for the customer name again. */
export class UnspeakableNameError extends Error {
  constructor() { super('Customer name cannot be spoken safely'); this.name = 'UnspeakableNameError'; }
}
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
function name(value: unknown): string {
  const clean = typeof value === 'string' ? value.replace(/[\p{Cc}]/gu, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim() : '';
  if (!/[\p{L}\p{N}]/u.test(clean) || Array.from(graphemes.segment(clean)).length > 60) throw new UnspeakableNameError();
  return clean;
}
const unsupported = 'कृपया हिंदी, तेलुगु या अंग्रेज़ी में बोलें। దయచేసి హిందీ, తెలుగు లేదా ఆంగ్లంలో మాట్లాడండి. Please speak in Hindi, Telugu or English.';
function templates(lang: Language): Record<MessageKey, Template> {
  const n = (v: unknown) => name(v);
  const a = (v: unknown) => formatSpokenAmount(v as number, lang);
  const customer = (p: Params) => (p.customer ?? {}) as { name?: string; kind?: string };
  const aliases = (p: Params) => Array.isArray(p.candidates) ? p.candidates.map((c: { alias?: string }) => n(c.alias)).join(', ') : '';
  const read = (p: Params) => {
    const c = customer(p), who = n(c.name), amountPaise = p.amountPaise as number, amount = a(amountPaise);
    const prior = p.priorBalancePaise == null ? null : p.priorBalancePaise as number;
    if (c.kind === 'new') {
      if (lang === 'hi-IN') return `ये नए ग्राहक हैं। ${who} के खाते में ${amount} जोड़ दूं?`;
      if (lang === 'te-IN') return `${who} కొత్త కస్టమర్. ${amount} చేర్చనా?`;
      return `New customer. Add ${amount} for ${who}?`;
    }
    if (prior !== null && prior > 0) {
      const total = prior + amountPaise;
      if (!Number.isSafeInteger(prior) || !Number.isSafeInteger(total)) throw new RangeError('Invalid balance');
      if (lang === 'hi-IN') return `${who} का ${a(prior)} बाकी है। ${amount} जोड़ने पर कुल ${a(total)} होगा। जोड़ दूं?`;
      if (lang === 'te-IN') return `${who} బాకీ ${a(prior)} ఉంది. ${amount} కలిపితే మొత్తం ${a(total)}. చేర్చనా?`;
      return `${who} owes ${a(prior)}. With ${amount} more, total is ${a(total)}. Add it?`;
    }
    if (prior !== null && prior < 0) {
      const total = prior + amountPaise;
      if (!Number.isSafeInteger(prior) || !Number.isSafeInteger(total)) throw new RangeError('Invalid balance');
      if (lang === 'hi-IN') {
        const outcome = total < 0 ? `${a(-total)} अग्रिम बचेगा` : total === 0 ? 'हिसाब बराबर होगा' : `${a(total)} बाकी होगा`;
        return `${who} के पास ${a(-prior)} अग्रिम है। ${amount} जोड़ने पर ${outcome}। जोड़ दूं?`;
      }
      if (lang === 'te-IN') {
        const outcome = total < 0 ? `${a(-total)} ముందస్తు మిగులుతుంది` : total === 0 ? 'ఖాతా సరిపోతుంది' : `${a(total)} బాకీ అవుతుంది`;
        return `${who} దగ్గర ${a(-prior)} ముందస్తు ఉంది. ${amount} కలిపితే ${outcome}. చేర్చనా?`;
      }
      const outcome = total < 0 ? `${a(-total)} advance stays` : total === 0 ? 'it settles to zero' : `${a(total)} is due`;
      return `${who} has ${a(-prior)} advance. With ${amount} added, ${outcome}. Add it?`;
    }
    if (lang === 'hi-IN') return `${who} के खाते में ${amount} जोड़ दूं?`;
    if (lang === 'te-IN') return `${who} ఖాతాలో ${amount} చేర్చనా?`;
    return `Add ${amount} for ${who}?`;
  };
  if (lang === 'hi-IN') return {
    ask_amount: () => 'कितने रुपये उधार लिखूं?',
    ask_customer: () => 'किसका नाम लिखना है?',
    ask_alias: p => `ये नाम मिले: ${aliases(p)}। इनमें से कौन?`,
    ask_create_customer: p => `${n(p.name)} नाम का खाता नहीं है। नया खाता बना दूं?`,
    readback: read,
    readback_after_correction: p => `अच्छा। ${read(p)}`,
    cancelled: () => 'ठीक है, कुछ नहीं लिखा।',
    committed: p => `${a(p.amountPaise)} जोड़ दिए हैं। ${Number(p.balancePaise) < 0 ? `${n(p.customerName)} के पास अब ${a(-(p.balancePaise as number))} अग्रिम है।` : `${n(p.customerName)} का कुल बाकी अब ${a(p.balancePaise)} है।`}`,
    balance: p => Number(p.balancePaise) < 0 ? `${n(p.customerName)} के पास ${a(-(p.balancePaise as number))} अग्रिम है।` : p.balancePaise === 0 ? `${n(p.customerName)} का कोई बाकी नहीं है।` : `${n(p.customerName)} का कुल बाकी ${a(p.balancePaise)} है।`,
    repeat_request: () => 'माफ़ कीजिए, समझ नहीं आया। एक बार फिर बोलें।',
    unsupported_language: () => unsupported,
    repayment_unsupported: () => 'अभी जमा लिखने की सुविधा नहीं है। कुछ भी सेव नहीं हुआ।',
    commit_failed: () => 'कुछ भी सेव नहीं हुआ। कृपया फिर कोशिश करें।',
    commit_uncertain_retrying: () => 'अभी पक्का नहीं कि सेव हुआ या नहीं। दोबारा न लिखे, इसलिए पहले जांच करूंगा।',
    session_expired: () => 'बातचीत का समय खत्म हो गया। फिर शुरू करने के लिए माइक दबाएं।',
  };
  if (lang === 'te-IN') return {
    ask_amount: () => 'ఎంత బాకీ రాయాలి?',
    ask_customer: () => 'ఎవరి పేరు రాయాలి?',
    ask_alias: p => `ఈ పేర్లు ఉన్నాయి: ${aliases(p)}. వీరిలో ఎవరు?`,
    ask_create_customer: p => `${n(p.name)} ఖాతా లేదు. కొత్త ఖాతా తెరవనా?`,
    readback: read,
    readback_after_correction: p => `అలాగే. ${read(p)}`,
    cancelled: () => 'సరే, ఏమీ రాయలేదు.',
    committed: p => `${a(p.amountPaise)} చేర్చాను. ${Number(p.balancePaise) < 0 ? `${n(p.customerName)} దగ్గర ఇప్పుడు ${a(-(p.balancePaise as number))} ముందస్తు ఉంది.` : `${n(p.customerName)} మొత్తం బాకీ ఇప్పుడు ${a(p.balancePaise)}.`}`,
    balance: p => Number(p.balancePaise) < 0 ? `${n(p.customerName)} దగ్గర ${a(-(p.balancePaise as number))} ముందస్తు ఉంది.` : p.balancePaise === 0 ? `${n(p.customerName)} బాకీ ఏమీ లేదు.` : `${n(p.customerName)} మొత్తం బాకీ ${a(p.balancePaise)}.`,
    repeat_request: () => 'క్షమించండి, అర్థం కాలేదు. మళ్లీ చెప్పండి.',
    unsupported_language: () => unsupported,
    repayment_unsupported: () => 'జమ రాసే సౌకర్యం ఇంకా లేదు. ఏమీ సేవ్ కాలేదు.',
    commit_failed: () => 'ఏమీ సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.',
    commit_uncertain_retrying: () => 'సేవ్ అయిందో లేదో పక్కాగా తెలియదు. రెండుసార్లు రాయకుండా ఉండేందుకు ముందు తనిఖీ చేస్తాను.',
    session_expired: () => 'మాటల సమయం ముగిసింది. మళ్లీ మొదలుపెట్టడానికి మైక్ నొక్కండి.',
  };
  return {
    ask_amount: () => 'How much should I add?',
    ask_customer: () => 'Which customer is this for?',
    ask_alias: p => `I found these names: ${aliases(p)}. Which one?`,
    ask_create_customer: p => `No account for ${n(p.name)}. Create a new one?`,
    readback: read,
    readback_after_correction: p => `Got it. ${read(p)}`,
    cancelled: () => 'Cancelled. Nothing was saved.',
    committed: p => `Added ${a(p.amountPaise)}. ${Number(p.balancePaise) < 0 ? `${n(p.customerName)} now has ${a(-(p.balancePaise as number))} advance.` : `${n(p.customerName)} now owes ${a(p.balancePaise)}.`}`,
    balance: p => Number(p.balancePaise) < 0 ? `${n(p.customerName)} has ${a(-(p.balancePaise as number))} advance.` : p.balancePaise === 0 ? `${n(p.customerName)} has no pending balance.` : `${n(p.customerName)} owes ${a(p.balancePaise)}.`,
    repeat_request: () => 'Sorry, I missed that. Could you say it again?',
    unsupported_language: () => unsupported,
    repayment_unsupported: () => 'Repayments are not ready yet. Nothing was saved.',
    commit_failed: () => 'Nothing was saved. Please try again.',
    commit_uncertain_retrying: () => 'I cannot tell if that saved yet. I will check first to avoid adding it twice.',
    session_expired: () => 'This chat ended. Tap the mic to start again.',
  };
}
export function formatMessage(key: MessageKey, params: Params, language: Language): string {
  return templates(language)[key](params);
}
