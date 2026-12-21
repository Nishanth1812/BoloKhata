import type { Language } from '@/lib/audio/types';

/** All screen-owned UI copy for the three supported languages. Voice-session fault copy stays with the hook. */
export type UiStrings = {
  languageLabel: string;
  tabLedger: string;
  tabCustomers: string;
  tabsLabel: string;
  totalOutstanding: string;
  customersOwing: (count: number) => string;
  trySaying: string;
  example: string;
  examples: readonly [string, string, string];
  recentTransactions: string;
  ledgerTitle: string;
  customersTitle: string;
  openLedger: string;
  closeLedger: string;
  loading: string;
  listError: string;
  retry: string;
  emptyTransactions: string;
  emptyCustomers: string;
  advance: string;
  credit: string;
  repayment: string;
  voiceControlLabel: string;
  statusIdle: string;
  statusRequestingMic: string;
  statusListening: string;
  statusNeedsAnswer: string;
  statusProcessing: string;
  statusSpeaking: string;
  statusSaved: string;
  statusError: string;
  helperClosed: string;
  helperStart: string;
  helperListening: string;
  helperProcessing: string;
  helperSpeaking: string;
  helperRequestingMic: string;
  helperMicBlocked: string;
  helperIdle: string;
  primaryStartNew: string;
  primaryTapToStart: string;
  primaryRequestingMic: string;
  primaryDoneSpeaking: string;
  primaryProcessing: string;
  primarySpeaking: string;
  primaryTryMicAgain: string;
  primaryTapToSpeak: string;
  endConversation: string;
  endShort: string;
  typeInstead: string;
  typeShort: string;
  closeTyping: string;
  typedPlaceholder: string;
  send: string;
  youSaid: string;
  assistantReplyLabel: string;
  confirmTitle: string;
  newCustomerTag: string;
  balanceBefore: string;
  balanceAfter: string;
  confirmHint: string;
  savedHeading: string;
  savedBody: string;
  balanceLabel: string;
  balanceOwes: (name: string, amount: string) => string;
  balanceAdvance: (name: string, amount: string) => string;
  balanceSettled: (name: string, amount: string) => string;
};

const STRINGS: Record<Language, UiStrings> = {
  'en-IN': {
    languageLabel: 'Language',
    tabLedger: 'Recent transactions',
    tabCustomers: 'Customers',
    tabsLabel: 'Ledger views',
    totalOutstanding: 'Total outstanding credit',
    customersOwing: (count) =>
      count === 0 ? 'All settled' : count === 1 ? '1 customer owes' : `${count} customers owe`,
    trySaying: 'Try saying',
    example: 'I gave Ramesh ₹450 of goods on credit.',
    examples: [
      'I gave Ramesh ₹450 of goods on credit.',
      'I gave Anita Sharma ₹200 credit.',
      'How much does Suresh owe?',
    ],
    recentTransactions: 'Recent transactions',
    ledgerTitle: 'Ledger',
    customersTitle: 'Customers',
    openLedger: 'Ledger',
    closeLedger: 'Close',
    loading: 'Loading…',
    listError: 'Could not load this list. Tap below to try again.',
    retry: 'Try again',
    emptyTransactions: 'No transactions yet. Tap the mic to start.',
    emptyCustomers: 'No customers yet. Tap the mic to start.',
    advance: 'advance',
    credit: 'credit',
    repayment: 'repayment',
    voiceControlLabel: 'Voice control',
    statusIdle: 'Ready',
    statusRequestingMic: 'Requesting microphone',
    statusListening: 'Listening',
    statusNeedsAnswer: 'Needs your answer',
    statusProcessing: 'Processing',
    statusSpeaking: 'Speaking',
    statusSaved: 'Saved',
    statusError: 'Error',
    helperClosed: 'Conversation finished. Start a new one to record more.',
    helperStart: 'Choose a language, then tap the mic to start.',
    helperListening: 'Speak now, then tap Done speaking.',
    helperProcessing: 'Working on that.',
    helperSpeaking: 'Playing the reply.',
    helperRequestingMic: 'Waiting for microphone permission.',
    helperMicBlocked: 'Type instead, or allow the microphone and try again.',
    helperIdle: 'Tap the mic to speak, or type instead.',
    primaryStartNew: 'Start a new conversation',
    primaryTapToStart: 'Tap to start',
    primaryRequestingMic: 'Requesting mic',
    primaryDoneSpeaking: 'Done speaking',
    primaryProcessing: 'Processing',
    primarySpeaking: 'Speaking',
    primaryTryMicAgain: 'Try mic again',
    primaryTapToSpeak: 'Tap to speak',
    endConversation: 'End conversation',
    endShort: 'End',
    typeInstead: 'Type instead',
    typeShort: 'Type',
    closeTyping: 'Hide keyboard input',
    typedPlaceholder: 'Type what you want to record…',
    send: 'Send',
    youSaid: 'You said',
    assistantReplyLabel: 'Assistant reply',
    confirmTitle: 'Confirm entry',
    newCustomerTag: 'New customer',
    balanceBefore: 'Before',
    balanceAfter: 'After',
    confirmHint: 'Say yes to save, or say the correction.',
    savedHeading: 'Saved',
    savedBody: 'The transaction is recorded in your ledger.',
    balanceLabel: 'Balance',
    balanceOwes: (name, amount) => `${name} owes ${amount}`,
    balanceAdvance: (name, amount) => `${name} has ${amount} advance`,
    balanceSettled: (name, amount) => `${name} balance is ${amount}`,
  },
  'hi-IN': {
    languageLabel: 'भाषा',
    tabLedger: 'हाल के लेन-देन',
    tabCustomers: 'ग्राहक',
    tabsLabel: 'खाता देखें',
    totalOutstanding: 'कुल बकाया उधार',
    customersOwing: (count) => (count === 0 ? 'कोई बकाया नहीं' : `${count} ग्राहकों पर बकाया`),
    trySaying: 'बोलकर देखें',
    example: 'रमेश को 450 रुपये का सामान उधार दिया।',
    examples: [
      'रमेश को 450 रुपये का सामान उधार दिया।',
      'अनीता शर्मा को 200 रुपये उधार दिए।',
      'सुरेश पर कितना बकाया है?',
    ],
    recentTransactions: 'हाल के लेन-देन',
    ledgerTitle: 'खाता',
    customersTitle: 'ग्राहक',
    openLedger: 'खाता',
    closeLedger: 'बंद करें',
    loading: 'लोड हो रहा है…',
    listError: 'यह सूची लोड नहीं हुई। फिर कोशिश करने के लिए नीचे बटन दबाएं।',
    retry: 'फिर कोशिश करें',
    emptyTransactions: 'अभी कोई लेन-देन नहीं हुआ। शुरू करने के लिए माइक दबाएं।',
    emptyCustomers: 'अभी कोई ग्राहक नहीं है। शुरू करने के लिए माइक दबाएं।',
    advance: 'अग्रिम',
    credit: 'उधार दिया',
    repayment: 'वापस मिला',
    voiceControlLabel: 'आवाज़ नियंत्रण',
    statusIdle: 'तैयार',
    statusRequestingMic: 'माइक की अनुमति ली जा रही है',
    statusListening: 'सुन रहे हैं',
    statusNeedsAnswer: 'आपका जवाब चाहिए',
    statusProcessing: 'समझ रहे हैं',
    statusSpeaking: 'बोल रहे हैं',
    statusSaved: 'सेव हो गया',
    statusError: 'गड़बड़ हुई',
    helperClosed: 'यह बातचीत पूरी हो गई। आगे दर्ज करने के लिए नई बातचीत शुरू करें।',
    helperStart: 'भाषा चुनें, फिर शुरू करने के लिए माइक दबाएं।',
    helperListening: 'बोलिए, फिर हो गया दबाएं।',
    helperProcessing: 'इस पर काम चल रहा है।',
    helperSpeaking: 'जवाब सुनाया जा रहा है।',
    helperRequestingMic: 'माइक्रोफ़ोन अनुमति का इंतज़ार है।',
    helperMicBlocked: 'लिखकर बताएं, या माइक की अनुमति देकर फिर कोशिश करें।',
    helperIdle: 'बोलने के लिए माइक दबाएं, या लिखकर बताएं।',
    primaryStartNew: 'नई बातचीत शुरू करें',
    primaryTapToStart: 'शुरू करने के लिए दबाएं',
    primaryRequestingMic: 'माइक चालू हो रहा है',
    primaryDoneSpeaking: 'बोलना हो गया',
    primaryProcessing: 'समझ रहे हैं',
    primarySpeaking: 'जवाब चल रहा है',
    primaryTryMicAgain: 'माइक फिर से आज़माएं',
    primaryTapToSpeak: 'बोलने के लिए दबाएं',
    endConversation: 'बातचीत खत्म करें',
    endShort: 'खत्म',
    typeInstead: 'लिखकर बताएं',
    typeShort: 'लिखें',
    closeTyping: 'लिखने वाला बॉक्स बंद करें',
    typedPlaceholder: 'जैसे: रमेश को 450 रुपये उधार…',
    send: 'भेजें',
    youSaid: 'आपने कहा',
    assistantReplyLabel: 'सहायक का जवाब',
    confirmTitle: 'दर्ज करने से पहले जांचें',
    newCustomerTag: 'नए ग्राहक',
    balanceBefore: 'पहले',
    balanceAfter: 'बाद में',
    confirmHint: 'सेव करने के लिए हाँ बोलें, या सुधार बताएं।',
    savedHeading: 'सेव हो गया',
    savedBody: 'लेन-देन आपके खाते में दर्ज हो गया है।',
    balanceLabel: 'बकाया',
    balanceOwes: (name, amount) => `${name} पर ${amount} बकाया है`,
    balanceAdvance: (name, amount) => `${name} के ${amount} अग्रिम जमा हैं`,
    balanceSettled: (name, amount) => `${name} का हिसाब ${amount} है`,
  },
  'te-IN': {
    languageLabel: 'భాష',
    tabLedger: 'ఇటీవలి లావాదేవీలు',
    tabCustomers: 'కస్టమర్లు',
    tabsLabel: 'ఖాతా వీక్షణలు',
    totalOutstanding: 'మొత్తం బాకీ',
    customersOwing: (count) =>
      count === 0 ? 'బాకీలు ఏమీ లేవు' : count === 1 ? '1 కస్టమర్ బాకీ' : `${count} కస్టమర్లు బాకీ`,
    trySaying: 'ఇలా చెప్పండి',
    example: 'రమేష్‌కు 450 రూపాయల సామాను అప్పుగా ఇచ్చాను.',
    examples: [
      'రమేష్‌కు 450 రూపాయల సామాను అప్పుగా ఇచ్చాను.',
      'అనిత శర్మకు 200 రూపాయలు అప్పు ఇచ్చాను.',
      'సురేష్ ఎంత బాకీ ఉన్నారు?',
    ],
    recentTransactions: 'ఇటీవలి లావాదేవీలు',
    ledgerTitle: 'ఖాతా',
    customersTitle: 'కస్టమర్లు',
    openLedger: 'ఖాతా',
    closeLedger: 'మూసివేయి',
    loading: 'లోడ్ అవుతోంది…',
    listError: 'ఈ జాబితా లోడ్ కాలేదు. మళ్లీ ప్రయత్నించడానికి కింది బటన్ నొక్కండి.',
    retry: 'మళ్లీ ప్రయత్నించండి',
    emptyTransactions: 'ఇంకా లావాదేవీలు లేవు. ప్రారంభించడానికి మైక్ నొక్కండి.',
    emptyCustomers: 'ఇంకా కస్టమర్లు లేరు. ప్రారంభించడానికి మైక్ నొక్కండి.',
    advance: 'ముందస్తు మొత్తం',
    credit: 'అప్పుగా ఇచ్చారు',
    repayment: 'తిరిగి చెల్లించారు',
    voiceControlLabel: 'వాయిస్ నియంత్రణ',
    statusIdle: 'సిద్ధం',
    statusRequestingMic: 'మైక్ అనుమతి అడుగుతోంది',
    statusListening: 'వింటోంది',
    statusNeedsAnswer: 'మీ సమాధానం కావాలి',
    statusProcessing: 'ప్రాసెస్ చేస్తోంది',
    statusSpeaking: 'చెబుతోంది',
    statusSaved: 'సేవ్ అయింది',
    statusError: 'లోపం',
    helperClosed: 'ఈ సంభాషణ ముగిసింది. మరింత నమోదు చేయడానికి కొత్తది ప్రారంభించండి.',
    helperStart: 'భాషను ఎంచుకుని, ప్రారంభించడానికి మైక్ నొక్కండి.',
    helperListening: 'మాట్లాడండి, ఆపై పూర్తయింది నొక్కండి.',
    helperProcessing: 'పని జరుగుతోంది.',
    helperSpeaking: 'సమాధానం వినిపిస్తోంది.',
    helperRequestingMic: 'మైక్రోఫోన్ అనుమతి కోసం వేచి ఉంది.',
    helperMicBlocked: 'టైప్ చేయండి, లేదా మైక్ అనుమతి ఇచ్చి మళ్లీ ప్రయత్నించండి.',
    helperIdle: 'మాట్లాడటానికి మైక్ నొక్కండి, లేదా టైప్ చేయండి.',
    primaryStartNew: 'కొత్త సంభాషణ ప్రారంభించండి',
    primaryTapToStart: 'ప్రారంభించడానికి నొక్కండి',
    primaryRequestingMic: 'మైక్ తెరుస్తోంది',
    primaryDoneSpeaking: 'మాట్లాడటం పూర్తయింది',
    primaryProcessing: 'ప్రాసెస్ చేస్తోంది',
    primarySpeaking: 'చెబుతోంది',
    primaryTryMicAgain: 'మైక్ మళ్లీ ప్రయత్నించండి',
    primaryTapToSpeak: 'మాట్లాడటానికి నొక్కండి',
    endConversation: 'సంభాషణ ముగించండి',
    endShort: 'ముగించు',
    typeInstead: 'బదులుగా టైప్ చేయండి',
    typeShort: 'టైప్',
    closeTyping: 'టైపింగ్ బాక్స్ మూసివేయి',
    typedPlaceholder: 'ఉదా: రమేష్‌కు 450 అప్పు…',
    send: 'పంపు',
    youSaid: 'మీరు చెప్పింది',
    assistantReplyLabel: 'సహాయకుడి సమాధానం',
    confirmTitle: 'నమోదు నిర్ధారణ',
    newCustomerTag: 'కొత్త కస్టమర్',
    balanceBefore: 'ముందు',
    balanceAfter: 'తర్వాత',
    confirmHint: 'సేవ్ చేయడానికి అవును అని చెప్పండి, లేదా మార్పు చెప్పండి.',
    savedHeading: 'సేవ్ అయింది',
    savedBody: 'లావాదేవీ మీ ఖాతాలో నమోదైంది.',
    balanceLabel: 'బాకీ',
    balanceOwes: (name, amount) => `${name} ${amount} బాకీ ఉన్నారు`,
    balanceAdvance: (name, amount) => `${name} వద్ద ${amount} ముందస్తు మొత్తం ఉంది`,
    balanceSettled: (name, amount) => `${name} ఖాతా నిల్వ ${amount}`,
  },
};

export function uiStrings(language: Language): UiStrings {
  return STRINGS[language];
}
