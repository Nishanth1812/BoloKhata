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
    const c = customer(p), who = n(c.name), amount = a(p.amountPaise);
    const prior = p.priorBalancePaise == null ? 0 : p.priorBalancePaise as number;
    if (lang === 'hi-IN') return c.kind === 'new' ? `यह नए ग्राहक हैं। ${who} के नाम पर ${amount} जोड़ दूं?` : prior > 0 ? `${who} का पहले से ${a(prior)} उधार है। क्या मैं ${amount} और जोड़ दूं?` : `${who} के नाम पर ${amount} जोड़ दूं?`;
    if (lang === 'te-IN') return c.kind === 'new' ? `ఇది కొత్త కస్టమర్. ${who} పేరుతో ${amount} చేర్చనా?` : prior > 0 ? `${who} ఇప్పటికే ${a(prior)} బాకీ ఉన్నారు. మరో ${amount} చేర్చనా?` : `${who} పేరుతో ${amount} చేర్చనా?`;
    return c.kind === 'new' ? `This is a new customer. Add ${amount} for ${who}?` : prior > 0 ? `${who} already owes ${a(prior)}. Add another ${amount}?` : `Add ${amount} for ${who}?`;
  };
  if (lang === 'hi-IN') return {
    ask_amount: () => 'कितने रुपये उधार दिए?', ask_customer: () => 'ग्राहक का नाम क्या है?', ask_alias: p => `ये नाम मिले: ${aliases(p)}। इनमें से कौन हैं?`, ask_create_customer: p => `${n(p.name)} नाम का ग्राहक नहीं मिला। क्या नया ग्राहक जोड़ूं?`, readback: read, readback_after_correction: p => `ठीक है। ${read(p)}`,
    cancelled: () => 'ठीक है, रद्द कर दिया।', committed: p => `${a(p.amountPaise)} जोड़ दिए हैं। ${Number(p.balancePaise) < 0 ? `${n(p.customerName)} के पास अब ${a(-(p.balancePaise as number))} अग्रिम हैं।` : `${n(p.customerName)} का कुल उधार अब ${a(p.balancePaise)} है।`}`, balance: p => Number(p.balancePaise) < 0 ? `${n(p.customerName)} के पास ${a(-(p.balancePaise as number))} अग्रिम हैं।` : p.balancePaise === 0 ? `${n(p.customerName)} का कोई उधार नहीं है।` : `${n(p.customerName)} का कुल उधार ${a(p.balancePaise)} है।`, repeat_request: () => 'समझ नहीं आया। कृपया फिर से बोलें।', unsupported_language: () => unsupported, repayment_unsupported: () => 'अभी उधार चुकाने की सुविधा नहीं है। कुछ भी दर्ज नहीं हुआ।', commit_failed: () => 'कुछ भी सेव नहीं हुआ। कृपया फिर से कोशिश करें।', commit_uncertain_retrying: () => 'पता नहीं सेव हुआ या नहीं। दोबारा दर्ज होने से बचाने के लिए फिर कोशिश करने से पहले जांच करूंगा।', session_expired: () => 'सत्र समाप्त हो गया। फिर शुरू करने के लिए माइक्रोफोन दबाएं।',
  };
  if (lang === 'te-IN') return {
    ask_amount: () => 'ఎంత అప్పుగా ఇచ్చారు?', ask_customer: () => 'కస్టమర్ పేరు ఏమిటి?', ask_alias: p => `ఈ పేర్లు కనిపించాయి: ${aliases(p)}. వీరిలో ఎవరు?`, ask_create_customer: p => `${n(p.name)} అనే కస్టమర్ కనిపించలేదు. కొత్త కస్టమర్‌ను చేర్చనా?`, readback: read, readback_after_correction: p => `సరే. ${read(p)}`,
    cancelled: () => 'సరే, రద్దు చేశాను.', committed: p => `${a(p.amountPaise)} చేర్చాను. ${Number(p.balancePaise) < 0 ? `${n(p.customerName)} వద్ద ఇప్పుడు ${a(-(p.balancePaise as number))} ముందస్తు మొత్తం ఉంది.` : `${n(p.customerName)} మొత్తం బాకీ ఇప్పుడు ${a(p.balancePaise)}.`}`, balance: p => Number(p.balancePaise) < 0 ? `${n(p.customerName)} వద్ద ${a(-(p.balancePaise as number))} ముందస్తు మొత్తం ఉంది.` : p.balancePaise === 0 ? `${n(p.customerName)} బాకీ ఏమీ లేదు.` : `${n(p.customerName)} మొత్తం బాకీ ${a(p.balancePaise)}.`, repeat_request: () => 'అర్థం కాలేదు. దయచేసి మళ్లీ చెప్పండి.', unsupported_language: () => unsupported, repayment_unsupported: () => 'అప్పు తిరిగి చెల్లింపులు ఇంకా అందుబాటులో లేవు. ఏమీ నమోదు కాలేదు.', commit_failed: () => 'ఏమీ సేవ్ కాలేదు. దయచేసి మళ్లీ ప్రయత్నించండి.', commit_uncertain_retrying: () => 'సేవ్ అయిందో లేదో తెలియదు. రెండుసార్లు నమోదు కాకుండా మళ్లీ ప్రయత్నించే ముందు తనిఖీ చేస్తాను.', session_expired: () => 'సమయం ముగిసింది. మళ్లీ మొదలుపెట్టడానికి మైక్రోఫోన్ నొక్కండి.',
  };
  return {
    ask_amount: () => 'How much credit did you give?', ask_customer: () => 'What is the customer’s name?', ask_alias: p => `I found these names: ${aliases(p)}. Which one?`, ask_create_customer: p => `I could not find a customer named ${n(p.name)}. Add a new customer?`, readback: read, readback_after_correction: p => `Okay. ${read(p)}`,
    cancelled: () => 'Okay, cancelled.', committed: p => `Added ${a(p.amountPaise)}. ${Number(p.balancePaise) < 0 ? `${n(p.customerName)} now has an advance of ${a(-(p.balancePaise as number))}.` : `${n(p.customerName)} now owes a total of ${a(p.balancePaise)}.`}`, balance: p => Number(p.balancePaise) < 0 ? `${n(p.customerName)} has an advance of ${a(-(p.balancePaise as number))}.` : p.balancePaise === 0 ? `${n(p.customerName)} has no outstanding balance.` : `${n(p.customerName)} owes a total of ${a(p.balancePaise)}.`, repeat_request: () => 'I could not understand. Please repeat.', unsupported_language: () => unsupported, repayment_unsupported: () => 'Repayments are not supported yet. Nothing was recorded.', commit_failed: () => 'Nothing was saved. Please try again.', commit_uncertain_retrying: () => 'I am not sure whether it was saved. I will check before trying again to avoid recording it twice.', session_expired: () => 'The session ended. Tap the microphone to start again.',
  };
}
export function formatMessage(key: MessageKey, params: Params, language: Language): string {
  return templates(language)[key](params);
}
