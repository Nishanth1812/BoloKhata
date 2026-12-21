# Native-speaker review

Placeholders in braces represent sanitized names, formatted amounts, or aliases. Please review all variants for natural shopkeeper-facing speech and unit agreement.

## Hindi

- ask_amount: `कितने रुपये उधार लिखूं?` — Check natural phrasing.
- ask_customer: `किसका नाम लिखना है?` — Check register.
- ask_alias: `ये नाम मिले: {aliases}। इनमें से कौन?` — Check whether this clearly distinguishes aliases.
- ask_create_customer: `{name} नाम का खाता नहीं है। नया खाता बना दूं?` — Check register and warmth.
- readback, existing with balance: `{name} का {prior} बाकी है। {amount} जोड़ने पर कुल {total} होगा। जोड़ दूं?` — Check बाकी, कुल and जोड़ दूं.
- readback, existing with advance (remaining advance): `{name} के पास {prior} अग्रिम है। {amount} जोड़ने पर {total} अग्रिम बचेगा। जोड़ दूं?` — Check अग्रिम phrasing.
- readback, existing with advance (settled to zero): `{name} के पास {prior} अग्रिम है। {amount} जोड़ने पर हिसाब बराबर होगा। जोड़ दूं?` — Check हिसाब बराबर phrasing.
- readback, existing with advance (turns due): `{name} के पास {prior} अग्रिम है। {amount} जोड़ने पर {total} बाकी होगा। जोड़ दूं?` — Check अग्रिम to बाकी transition.
- readback, existing without balance: `{name} के खाते में {amount} जोड़ दूं?` — Check natural word order.
- readback, new: `ये नए ग्राहक हैं। {name} के खाते में {amount} जोड़ दूं?` — Check honorific agreement.
- readback_after_correction: `अच्छा। {readback}` — Check acknowledgement (must not use approval words).
- cancelled: `ठीक है, कुछ नहीं लिखा।` — Check register.
- committed: `{amount} जोड़ दिए हैं। {name} का कुल बाकी अब {balance} है।` — Check agreement and tense.
- committed (advance): `{amount} जोड़ दिए हैं। {name} के पास अब {balance} अग्रिम है।` — Check अग्रिम wording.
- balance, positive: `{name} का कुल बाकी {balance} है।` — Check बाकी usage.
- balance, zero: `{name} का कोई बाकी नहीं है।` — Check natural phrasing.
- balance, advance: `{name} के पास {balance} अग्रिम है।` — Check अग्रिम wording.
- repeat_request: `माफ़ कीजिए, समझ नहीं आया। एक बार फिर बोलें।` — Check politeness.
- unsupported_language: `कृपया हिंदी, तेलुगु या अंग्रेज़ी में बोलें। దయచేసి హిందీ, తెలుగు లేదా ఆంగ్లంలో మాట్లాడండి. Please speak in Hindi, Telugu or English.` — Check language names and register; the complete message also contains Telugu and English.
- repayment_unsupported: `अभी जमा लिखने की सुविधा नहीं है। कुछ भी सेव नहीं हुआ।` — Check जमा clarity.
- commit_failed: `कुछ भी सेव नहीं हुआ। कृपया फिर कोशिश करें।` — Check loanword सेव.
- commit_uncertain_retrying: `अभी पक्का नहीं कि सेव हुआ या नहीं। दोबारा न लिखे, इसलिए पहले जांच करूंगा।` — Check gender, loanword, and clarity.
- session_expired: `बातचीत का समय खत्म हो गया। फिर शुरू करने के लिए माइक दबाएं।` — Check बातचीत and माइक.
- amount units: `{rupees} रुपया/रुपये {paise} पैसा/पैसे` (paise omitted when zero) — Check singular and fractional agreement.

## Telugu

- ask_amount: `ఎంత బాకీ రాయాలి?` — Check natural register.
- ask_customer: `ఎవరి పేరు రాయాలి?` — Check natural spoken phrasing.
- ask_alias: `ఈ పేర్లు ఉన్నాయి: {aliases}. వీరిలో ఎవరు?` — Check whether aliases are clear.
- ask_create_customer: `{name} ఖాతా లేదు. కొత్త ఖాతా తెరవనా?` — Check word order and warmth.
- readback, existing with balance: `{name} బాకీ {prior} ఉంది. {amount} కలిపితే మొత్తం {total}. చేర్చనా?` — Check బాకీ, కలిపితే and చేర్చనా.
- readback, existing with advance (remaining advance): `{name} దగ్గర {prior} ముందస్తు ఉంది. {amount} కలిపితే {total} ముందస్తు మిగులుతుంది. చేర్చనా?` — Check ముందస్తు phrasing.
- readback, existing with advance (settled to zero): `{name} దగ్గర {prior} ముందస్తు ఉంది. {amount} కలిపితే ఖాతా సరిపోతుంది. చేర్చనా?` — Check ఖాతా సరిపోతుంది phrasing.
- readback, existing with advance (turns due): `{name} దగ్గర {prior} ముందస్తు ఉంది. {amount} కలిపితే {total} బాకీ అవుతుంది. చేర్చనా?` — Check ముందస్తు to బాకీ transition.
- readback, existing without balance: `{name} ఖాతాలో {amount} చేర్చనా?` — Check word order.
- readback, new: `{name} కొత్త కస్టమర్. {amount} చేర్చనా?` — Check loanword and naturalness.
- readback_after_correction: `అలాగే. {readback}` — Check acknowledgement (must not use approval words).
- cancelled: `సరే, ఏమీ రాయలేదు.` — Check register.
- committed: `{amount} చేర్చాను. {name} మొత్తం బాకీ ఇప్పుడు {balance}.` — Check word order and natural tense.
- committed (advance): `{amount} చేర్చాను. {name} దగ్గర ఇప్పుడు {balance} ముందస్తు ఉంది.` — Check ముందస్తు wording.
- balance, positive: `{name} మొత్తం బాకీ {balance}.` — Check possessive phrasing.
- balance, zero: `{name} బాకీ ఏమీ లేదు.` — Check possessive phrasing.
- balance, advance: `{name} దగ్గర {balance} ముందస్తు ఉంది.` — Check possessive wording.
- repeat_request: `క్షమించండి, అర్థం కాలేదు. మళ్లీ చెప్పండి.` — Check politeness.
- unsupported_language: `कृपया हिंदी, तेलुगु या अंग्रेज़ी में बोलें। దయచేసి హిందీ, తెలుగు లేదా ఆంగ్లంలో మాట్లాడండి. Please speak in Hindi, Telugu or English.` — Check language names; the complete message also contains Hindi and English.
- repayment_unsupported: `జమ రాసే సౌకర్యం ఇంకా లేదు. ఏమీ సేవ్ కాలేదు.` — Check phrasing for repayments.
- commit_failed: `ఏమీ సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.` — Check loanword సేవ్.
- commit_uncertain_retrying: `సేవ్ అయిందో లేదో పక్కాగా తెలియదు. రెండుసార్లు రాయకుండా ఉండేందుకు ముందు తనిఖీ చేస్తాను.` — Check loanword, clarity and word order.
- session_expired: `మాటల సమయం ముగిసింది. మళ్లీ మొదలుపెట్టడానికి మైక్ నొక్కండి.` — Check whether మాటల సమయం expresses session expiry naturally.
- amount units: `{rupees} రూపాయి/రూపాయలు {paise} పైసా/పైసలు` (paise omitted when zero) — Check singular and fractional agreement.

## English

- ask_amount: `How much should I add?`
- ask_customer: `Which customer is this for?`
- ask_alias: `I found these names: {aliases}. Which one?`
- ask_create_customer: `No account for {name}. Create a new one?`
- readback, existing with balance: `{name} owes {prior}. With {amount} more, total is {total}. Add it?`
- readback, existing with advance (remaining advance): `{name} has {prior} advance. With {amount} added, {total} advance stays. Add it?`
- readback, existing with advance (settled to zero): `{name} has {prior} advance. Adding {amount} settles it to zero. Add it?`
- readback, existing with advance (turns due): `{name} has {prior} advance. With {amount} added, {total} is due. Add it?`
- readback, existing without balance: `Add {amount} for {name}?`
- readback, new: `New customer. Add {amount} for {name}?`
- readback_after_correction: `Got it. {readback}` — Avoids approval words like `Okay`.
- cancelled: `Cancelled. Nothing was saved.`
- committed: `Added {amount}. {name} now owes {balance}.`
- committed (advance): `Added {amount}. {name} now has {balance} advance.`
- balance, positive: `{name} owes {balance}.`
- balance, zero: `{name} has no pending balance.`
- balance, advance: `{name} has {balance} advance.`
- repeat_request: `Sorry, I missed that. Could you say it again?`
- repayment_unsupported: `Repayments are not ready yet. Nothing was saved.`
- commit_failed: `Nothing was saved. Please try again.`
- commit_uncertain_retrying: `I cannot tell if that saved yet. I will check first to avoid adding it twice.`
- session_expired: `This chat ended. Tap the mic to start again.`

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
