import type { Language } from '@/lib/audio/types';

/** All screen-owned UI copy for the three supported languages. Voice-session copy stays with the hook. */
export type UiStrings = {
  languageLabel: string;
  tabSpeak: string;
  tabLedger: string;
  tabCustomers: string;
  tabsLabel: string;
  totalOutstanding: string;
  trySaying: string;
  example: string;
  recentTransactions: string;
  ledgerTitle: string;
  customersTitle: string;
  loading: string;
  listError: string;
  retry: string;
  emptyTransactions: string;
  emptyCustomers: string;
  advance: string;
  credit: string;
  repayment: string;
};

const STRINGS: Record<Language, UiStrings> = {
  'en-IN': {
    languageLabel: 'Language',
    tabSpeak: 'Speak',
    tabLedger: 'Ledger',
    tabCustomers: 'Customers',
    tabsLabel: 'Views',
    totalOutstanding: 'Total outstanding credit',
    trySaying: 'Try saying',
    example: 'I gave Ramesh ₹450 of goods on credit.',
    recentTransactions: 'Recent transactions',
    ledgerTitle: 'Ledger',
    customersTitle: 'Customers',
    loading: 'Loading…',
    listError: 'Could not load this list. Tap the button below to try again.',
    retry: 'Try again',
    emptyTransactions: 'No transactions yet. Record the first one by speaking.',
    emptyCustomers: 'No customers yet.',
    advance: 'advance',
    credit: 'credit',
    repayment: 'repayment',
  },
  'hi-IN': {
    languageLabel: 'भाषा',
    tabSpeak: 'बोलें',
    tabLedger: 'खाता',
    tabCustomers: 'ग्राहक',
    tabsLabel: 'व्यू चुनें',
    totalOutstanding: 'कुल बकाया उधार',
    trySaying: 'बोलकर देखें',
    example: 'रमेश को 450 रुपये का सामान उधार दिया।',
    recentTransactions: 'हाल के लेन-देन',
    ledgerTitle: 'खाता',
    customersTitle: 'ग्राहक',
    loading: 'लोड हो रहा है…',
    listError: 'यह सूची लोड नहीं हुई। फिर कोशिश करने के लिए नीचे बटन दबाएं।',
    retry: 'फिर कोशिश करें',
    emptyTransactions: 'अभी कोई लेन-देन नहीं हुआ। बोलकर पहला लेन-देन दर्ज करें।',
    emptyCustomers: 'अभी कोई ग्राहक नहीं है।',
    advance: 'अग्रिम',
    credit: 'उधार दिया',
    repayment: 'वापस मिला',
  },
  'te-IN': {
    languageLabel: 'భాష',
    tabSpeak: 'మాట్లాడండి',
    tabLedger: 'ఖాతా',
    tabCustomers: 'కస్టమర్లు',
    tabsLabel: 'వీక్షణలు',
    totalOutstanding: 'మొత్తం బాకీ',
    trySaying: 'ఇలా చెప్పండి',
    example: 'రమేష్‌కు 450 రూపాయల సామాను అప్పుగా ఇచ్చాను.',
    recentTransactions: 'ఇటీవలి లావాదేవీలు',
    ledgerTitle: 'ఖాతా',
    customersTitle: 'కస్టమర్లు',
    loading: 'లోడ్ అవుతోంది…',
    listError: 'ఈ జాబితా లోడ్ కాలేదు. మళ్లీ ప్రయత్నించడానికి కింది బటన్ నొక్కండి.',
    retry: 'మళ్లీ ప్రయత్నించండి',
    emptyTransactions: 'ఇంకా లావాదేవీలు లేవు. మాట్లాడి మొదటి లావాదేవీ నమోదు చేయండి.',
    emptyCustomers: 'ఇంకా కస్టమర్లు లేరు.',
    advance: 'ముందస్తు మొత్తం',
    credit: 'అప్పుగా ఇచ్చారు',
    repayment: 'తిరిగి చెల్లించారు',
  },
};

export function uiStrings(language: Language): UiStrings {
  return STRINGS[language];
}
