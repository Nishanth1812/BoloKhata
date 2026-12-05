# Native-speaker review

Placeholders in braces represent sanitized names, formatted amounts, or aliases. Please review all variants for natural shopkeeper-facing speech and unit agreement.

## Hindi

- ask_amount: `कितने रुपये उधार दिए?` — Check natural phrasing.
- ask_customer: `ग्राहक का नाम क्या है?` — Check register.
- ask_alias: `ये नाम मिले: {aliases}। इनमें से कौन हैं?` — Check whether this clearly distinguishes aliases.
- ask_create_customer: `{name} नाम का ग्राहक नहीं मिला। क्या नया ग्राहक जोड़ूं?` — Check register and gender.
- readback, existing with balance: `{name} का पहले से {prior} उधार है। क्या मैं {amount} और जोड़ दूं?` — Check उधार and जोड़ दूं.
- readback, existing without balance: `{name} के नाम पर {amount} जोड़ दूं?` — Check natural word order.
- readback, new: `यह नए ग्राहक हैं। {name} के नाम पर {amount} जोड़ दूं?` — Check honorific agreement.
- readback_after_correction: `ठीक है। {readback}` — Check acknowledgement.
- cancelled: `ठीक है, रद्द कर दिया।` — Check register.
- committed: `{amount} जोड़ दिए हैं। {name} का कुल उधार अब {balance} है।` — Check agreement and tense.
- balance, positive: `{name} का कुल उधार {balance} है।` — Check उधार usage.
- balance, zero: `{name} का कोई उधार नहीं है।` — Check natural phrasing.
- repeat_request: `समझ नहीं आया। कृपया फिर से बोलें।` — Check politeness.
- unsupported_language: `कृपया हिंदी, तेलुगु या अंग्रेज़ी में बोलें। దయచేసి హిందీ, తెలుగు లేదా ఆంగ్లంలో మాట్లాడండి. Please speak in Hindi, Telugu or English.` — Check language names and register; the complete message also contains Telugu and English.
- repayment_unsupported: `अभी उधार चुकाने की सुविधा नहीं है। कुछ भी दर्ज नहीं हुआ।` — Check clarity.
- commit_failed: `कुछ भी सेव नहीं हुआ। कृपया फिर से कोशिश करें।` — Check loanword सेव.
- commit_uncertain_retrying: `पता नहीं सेव हुआ या नहीं। दोबारा दर्ज होने से बचाने के लिए फिर कोशिश करने से पहले जांच करूंगा।` — Check gender, loanword, and clarity.
- session_expired: `सत्र समाप्त हो गया। फिर शुरू करने के लिए माइक्रोफोन दबाएं।` — Check सत्र and माइक्रोफोन.
- amount units: `{rupees} रुपया/रुपये {paise} पैसा/पैसे` (paise omitted when zero) — Check singular and fractional agreement.

## Telugu

- ask_amount: `ఎంత అప్పుగా ఇచ్చారు?` — Check natural register.
- ask_customer: `కస్టమర్ పేరు ఏమిటి?` — Check loanword కస్టమర్.
- ask_alias: `ఈ పేర్లు కనిపించాయి: {aliases}. వీరిలో ఎవరు?` — Check whether aliases are clear.
- ask_create_customer: `{name} అనే కస్టమర్ కనిపించలేదు. కొత్త కస్టమర్‌ను చేర్చనా?` — Check loanword and word order.
- readback, existing with balance: `{name} ఇప్పటికే {prior} బాకీ ఉన్నారు. మరో {amount} చేర్చనా?` — Check agreement and బాకీ.
- readback, existing without balance: `{name} పేరుతో {amount} చేర్చనా?` — Check word order.
- readback, new: `ఇది కొత్త కస్టమర్. {name} పేరుతో {amount} చేర్చనా?` — Check demonstrative and loanword.
- readback_after_correction: `సరే. {readback}` — Check acknowledgement.
- cancelled: `సరే, రద్దు చేశాను.` — Check register.
- committed: `{amount} చేర్చాను. {name} మొత్తం బాకీ ఇప్పుడు {balance}.` — Check word order and natural tense.
- balance, positive: `{name} మొత్తం బాకీ {balance}.` — Check possessive phrasing.
- balance, zero: `{name} బాకీ ఏమీ లేదు.` — Check possessive phrasing.
- repeat_request: `అర్థం కాలేదు. దయచేసి మళ్లీ చెప్పండి.` — Check politeness.
- unsupported_language: `कृपया हिंदी, तेलुगु या अंग्रेज़ी में बोलें। దయచేసి హిందీ, తెలుగు లేదా ఆంగ్లంలో మాట్లాడండి. Please speak in Hindi, Telugu or English.` — Check language names; the complete message also contains Hindi and English.
- repayment_unsupported: `అప్పు తిరిగి చెల్లింపులు ఇంకా అందుబాటులో లేవు. ఏమీ నమోదు కాలేదు.` — Check phrasing for repayments.
- commit_failed: `ఏమీ సేవ్ కాలేదు. దయచేసి మళ్లీ ప్రయత్నించండి.` — Check loanword సేవ్.
- commit_uncertain_retrying: `సేవ్ అయిందో లేదో తెలియదు. రెండుసార్లు నమోదు కాకుండా మళ్లీ ప్రయత్నించే ముందు తనిఖీ చేస్తాను.` — Check loanword, clarity and word order.
- session_expired: `సమయం ముగిసింది. మళ్లీ మొదలుపెట్టడానికి మైక్రోఫోన్ నొక్కండి.` — Check whether సమయం expresses session expiry.
- amount units: `{rupees} రూపాయి/రూపాయలు {paise} పైసా/పైసలు` (paise omitted when zero) — Check singular and fractional agreement.

## New and changed strings — needs native review

- NEW, Hindi committed advance: `{amount} जोड़ दिए हैं। {name} के पास अब {balance} अग्रिम हैं।` — Check अग्रिम, number agreement and word order.
- NEW, Hindi balance advance: `{name} के पास {balance} अग्रिम हैं।` — Check अग्रिम and number agreement.
- NEW, Telugu committed advance: `{amount} చేర్చాను. {name} వద్ద ఇప్పుడు {balance} ముందస్తు మొత్తం ఉంది.` — Check ముందస్తు మొత్తం and word order.
- NEW, Telugu balance advance: `{name} వద్ద {balance} ముందస్తు మొత్తం ఉంది.` — Check possessive wording.
- NEW, English committed advance: `Added {amount}. {name} now has an advance of {balance}.` — Check whether “advance” is clear.
- NEW, English balance advance: `{name} has an advance of {balance}.` — Check whether “advance” is clear.
- CHANGED, Hindi units: `1 रुपया`, `{N} रुपये`, `1 पैसा`, `{N} पैसे` — Check singular and plural agreement.
- CHANGED, Telugu units: `1 రూపాయి`, `{N} రూపాయలు`, `1 పైసా`, `{N} పైసలు` — Check singular and plural agreement.
- CHANGED, English units: `1 rupee`, `{N} rupees`, `1 paisa`, `{N} paise` — Check singular and plural agreement.

## UI strings

New screen labels in `src/components/voice/strings.ts`. Please check register and shopkeeper familiarity.

- languageLabel: Hindi `भाषा` — Check, as a legend for the language picker.
- languageLabel: Telugu `భాష` — Check, as a legend for the language picker.
- tabSpeak: Hindi `बोलें` — Check whether a single word is clear for the Speak tab.
- tabSpeak: Telugu `మాట్లాడండి` — Check whether a single word is clear for the Speak tab.
- tabLedger: Hindi `खाता` — Check choice between खाता and बहीखाता.
- tabLedger: Telugu `ఖాతా` — Check the loanword.
- tabCustomers: Hindi `ग्राहक` — Check singular used as a tab title.
- tabCustomers: Telugu `కస్టమర్లు` — Check loanword and plural.
- tabsLabel: Hindi `व्यू चुनें` — Check the loanword व्यू.
- tabsLabel: Telugu `వీక్షణలు` — Check whether this reads naturally as an aria label.
- totalOutstanding: Hindi `कुल बकाया उधार` — Check बकाया उधार phrasing.
- totalOutstanding: Telugu `మొత్తం బాకీ` — Check whether this clearly means total money owed.
- trySaying: Hindi `बोलकर देखें` — Check natural phrasing.
- trySaying: Telugu `ఇలా చెప్పండి` — Check natural phrasing.
- example: Hindi `रमेश को 450 रुपये का सामान उधार दिया।` — Check natural spoken phrasing.
- example: Telugu `రమేష్‌కు 450 రూపాయల సామాను అప్పుగా ఇచ్చాను.` — Check natural spoken phrasing.
- recentTransactions: Hindi `हाल के लेन-देन` — Check लेन-देन familiarity.
- recentTransactions: Telugu `ఇటీవలి లావాదేవీలు` — Check familiarity.
- loading: Hindi `लोड हो रहा है…` — Check loanword लोड.
- loading: Telugu `లోడ్ అవుతోంది…` — Check loanword లోడ్.
- listError: Hindi `यह सूची लोड नहीं हुई। फिर कोशिश करने के लिए नीचे बटन दबाएं।` — Check clarity.
- listError: Telugu `ఈ జాబితా లోడ్ కాలేదు. మళ్లీ ప్రయత్నించడానికి కింది బటన్ నొక్కండి.` — Check clarity.
- retry: Hindi `फिर कोशिश करें` — Check politeness.
- retry: Telugu `మళ్లీ ప్రయత్నించండి` — Check politeness.
- emptyTransactions: Hindi `अभी कोई लेन-देन नहीं हुआ। बोलकर पहला लेन-देन दर्ज करें।` — Check clarity.
- emptyTransactions: Telugu `ఇంకా లావాదేవీలు లేవు. మాట్లాడి మొదటి లావాదేవీ నమోదు చేయండి.` — Check clarity.
- emptyCustomers: Hindi `अभी कोई ग्राहक नहीं है।` — Check natural phrasing.
- emptyCustomers: Telugu `ఇంకా కస్టమర్లు లేరు.` — Check loanword.
- advance: Hindi `अग्रिम` — Check whether this clearly means money paid in advance.
- advance: Telugu `ముందస్తు మొత్తం` — Check whether this clearly means money paid in advance.
- credit: Hindi `उधार दिया` — Check, used as a screen-reader label for a CREDIT row.
- credit: Telugu `అప్పుగా ఇచ్చారు` — Check, used as a screen-reader label for a CREDIT row.
- repayment: Hindi `वापस मिला` — Check, used as a screen-reader label for a REPAYMENT row.
- repayment: Telugu `తిరిగి చెల్లించారు` — Check, used as a screen-reader label for a REPAYMENT row.
