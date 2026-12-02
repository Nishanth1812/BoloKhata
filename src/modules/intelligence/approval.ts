/** Strict allowlist: recognition can reject valid speech, but must not infer consent. */
export function isExplicitApproval(transcript: string, language: 'hi-IN' | 'te-IN' | 'en-IN'): boolean {
  const text = transcript.normalize('NFKC').toLowerCase();
  if (/\p{N}/u.test(text)) return false;
  const tokens = text.replace(/[^\p{L}\p{M}]+/gu, ' ').trim().split(/\s+/u).filter(Boolean);
  if (!tokens.length || tokens.length > 6) return false;
  const negative = new Set(['nahi', 'nahin', 'nai', 'mat', 'na', 'no', 'not', 'don', 'dont', 'vaddu', 'kaadu', 'ledu', 'cancel', 'रहने', 'नहीं', 'नही', 'मत', 'वद्दु', 'వద్దు', 'కాదు', 'లేదు']);
  if (tokens.some(t => negative.has(t))) return false;
  const fillers = new Set(['ji', 'bhai', 'sir', 'madam', 'please', 'na', 'thank', 'you', 'जी', 'भाई', 'jodo']);
  const common = ['ok', 'okay', 'yes'];
  const words: Record<typeof language, string[]> = {
    'hi-IN': [...common, 'haan', 'han', 'ha', 'haa', 'ji', 'sahi', 'bilkul', 'kardo', 'हाँ', 'हां', 'जी', 'सही', 'बिल्कुल'],
    'te-IN': [...common, 'avunu', 'avnu', 'sare', 'sari', 'cheyyandi', 'cheyyi', 'sarenu', 'అవును', 'సరే', 'చేయండి', 'చెయ్యి'],
    'en-IN': [...common, 'yeah', 'yep', 'correct', 'right', 'sure', 'confirm', 'confirmed'],
  };
  const phrases: Record<typeof language, string[]> = {
    'hi-IN': ['kar do', 'theek hai', 'thik hai', 'sahi hai', 'ठीक है', 'सही है', 'कर दो'],
    'te-IN': [], 'en-IN': ['do it', 'go ahead'],
  };
  const approvals = new Set(words[language] ?? []);
  const allowedPhrases = new Set(phrases[language] ?? []);
  let approved = false;
  for (let i = 0; i < tokens.length; i++) {
    if (i + 1 < tokens.length && allowedPhrases.has(`${tokens[i]} ${tokens[i + 1]}`)) { approved = true; i++; }
    else if (approvals.has(tokens[i])) approved = true;
    else if (!fillers.has(tokens[i])) return false;
  }
  return approved;
}
