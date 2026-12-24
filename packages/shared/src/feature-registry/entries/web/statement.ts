import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const VIEW = ['statement.view'];

export const statementEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.statement.uploads',
    category: 'banking',
    route: '/statement/uploads',
    allOf: VIEW,
    suggested: true,
    related: ['web.statement.transactions', 'web.banking.reconciliation'],
    en: {
      title: 'Bank statement uploads',
      description: 'Upload a bank statement file and track whether it was read.',
      synonyms: [
        'upload bank statement',
        'import bank statement',
        'bank pdf',
        'statement upload',
        'bank statement import',
        'upload statement',
        'bank statements',
        'upload passbook',
      ],
      guide: {
        steps: [
          'Open Bank statements from Banking in the left menu, then the Uploads tab.',
          'Choose Upload statement.',
          'Pick the bank account and choose the PDF, Excel or CSV file. Enter the PDF password only if it has one.',
          'Choose Upload and wait while the status shows the statement is being read.',
          'When it is read, choose View transactions to review the rows.',
        ],
        tips: ['Add the bank account in Masters first, or the account list stays empty.', 'If columns cannot be recognised you are asked to map them.', 'Rows already imported from an earlier upload are flagged as duplicates.'],
      },
    },
    hi: {
      title: 'बैंक स्टेटमेंट अपलोड',
      description: 'बैंक स्टेटमेंट फ़ाइल अपलोड करें और देखें कि वह पढ़ी गई या नहीं।',
      synonyms: ['बैंक स्टेटमेंट अपलोड', 'स्टेटमेंट अपलोड', 'bank statement upload karo', 'statement import', 'bank pdf upload', 'passbook upload'],
      guide: {
        steps: [
          'बाएँ मेन्यू में “बैंकिंग” के नीचे “बैंक स्टेटमेंट” खोलें, फिर “अपलोड” टैब।',
          '“स्टेटमेंट अपलोड करें” दबाएँ।',
          'बैंक खाता चुनें और PDF, Excel या CSV फ़ाइल चुनें। PDF पर पासवर्ड हो तभी भरें।',
          '“अपलोड करें” दबाएँ और स्टेटमेंट पढ़े जाने तक रुकें।',
          'पढ़ा जाने के बाद “लेनदेन देखें” से पंक्तियाँ जाँचें।',
        ],
        tips: ['पहले “मास्टर” में बैंक खाता जोड़ें, वरना खाता सूची खाली रहती है।', 'पहले से आयात पंक्तियाँ डुप्लिकेट के रूप में चिह्नित होती हैं।'],
      },
    },
  }),
  webEntry({
    id: 'web.statement.transactions',
    category: 'banking',
    route: '/statement/transactions',
    allOf: VIEW,
    related: ['web.statement.uploads', 'web.statement.parties'],
    en: {
      title: 'Bank statement transactions',
      description: 'Review every imported bank line and settle it against a party or ledger.',
      synonyms: [
        'statement transactions',
        'bank lines',
        'assign bank transactions',
        'unassigned bank entries',
        'settle bank transactions',
        'bank transaction review',
        'bank entries to review',
      ],
      guide: {
        steps: [
          'Open Bank statements from Banking in the left menu. Transactions is the first tab.',
          'Use the Unassigned tab to see rows not yet settled.',
          'Select rows and choose Add against party. Pick or create the party, or settle to a ledger such as Bank Charges.',
          'Check the Side: money out defaults to Purchase and money in to Sales.',
          'Choose Post to books on the assigned rows and confirm. Use Unpost to undo.',
        ],
        tips: ['Nothing posts to the books until you confirm.', 'Posted rows must be unposted before they can be changed.', 'Rows that look like earlier imports carry a duplicate flag; clear it before assigning.'],
      },
    },
    hi: {
      title: 'बैंक स्टेटमेंट लेन-देन',
      description: 'आयात हर बैंक लाइन देखें और उसे पार्टी या लेजर से मिलाएँ।',
      synonyms: ['स्टेटमेंट लेन-देन', 'बैंक लाइनें', 'bank transactions assign', 'unassigned bank entries', 'bank entry assign karo', 'bank line mapping'],
      guide: {
        steps: [
          'बाएँ मेन्यू में “बैंकिंग” के नीचे “बैंक स्टेटमेंट” खोलें। “लेन-देन” पहला टैब है।',
          '“पार्टी नहीं दी गई” टैब में वे पंक्तियाँ दिखती हैं जो अभी नहीं मिलाई गईं।',
          'पंक्तियाँ चुनकर “पार्टी में जोड़ें” दबाएँ। पार्टी चुनें या बनाएँ, या बैंक शुल्क जैसे लेजर में निपटाएँ।',
          '“ओर” जाँचें: पैसा बाहर पर “खरीद” और पैसा अंदर पर “बिक्री” डिफ़ॉल्ट है।',
          'मिलाई पंक्तियों पर “बही में पोस्ट करें” दबाकर पुष्टि करें। वापस लेने के लिए “अनपोस्ट करें”।',
        ],
        tips: ['आपकी पुष्टि के बिना कुछ भी बही में नहीं चढ़ता।', 'पोस्ट हुई पंक्ति बदलने से पहले “अनपोस्ट करें” करनी होगी।'],
      },
    },
  }),
  webEntry({
    id: 'web.statement.rules',
    category: 'banking',
    route: '/statement/rules',
    allOf: VIEW,
    related: ['web.statement.transactions', 'web.statement.uploads'],
    en: {
      title: 'Bank rules',
      description: 'Say once where a bank line goes. The next statement fills those lines in for you.',
      synonyms: ['bank rule', 'remember bank entries', 'auto fill bank lines', 'automatic bank entries', 'repeat bank transactions', 'bank narration rule', 'same entry every month', 'UPI rent rule'],
      guide: {
        steps: [
          'Open Bank statements from Banking in the left menu, then the Rules tab.',
          'Choose Add rule and type the words on the bank line, such as UPI RAMESH.',
          'Choose the account, customer or supplier the money goes to.',
          'Check the waiting lines shown, then choose Save rule.',
          'When you add a bank line against a party, you can also tick Remember this for next time.',
        ],
        tips: ['A rule never posts to the books. You still check the lines and post them.', 'If two rules disagree about a line, it is left for you.', 'Pause a rule to stop it without losing it.'],
      },
    },
    hi: {
      title: 'बैंक नियम',
      description: 'एक बार बताएँ कि बैंक की लाइन कहाँ जाती है। अगला स्टेटमेंट वे लाइनें अपने आप भर देगा।',
      synonyms: ['बैंक नियम', 'बैंक लाइन याद रखें', 'अपने आप भरें', 'bank rule banao', 'bank entry apne aap', 'har mahine wali entry'],
      guide: {
        steps: [
          'बाएँ मेन्यू में बैंकिंग के नीचे बैंक स्टेटमेंट खोलें, फिर नियम टैब।',
          'नियम जोड़ें दबाएँ और बैंक लाइन के शब्द लिखें, जैसे UPI RAMESH।',
          'वह खाता, ग्राहक या सप्लायर चुनें जहाँ पैसा जाता है।',
          'दिखाई गई बाकी लाइनें जाँचें, फिर नियम सहेजें।',
          'बैंक लाइन को पार्टी में डालते समय भी अगली बार के लिए याद रखें चुन सकते हैं।',
        ],
        tips: ['नियम कभी बहियों में पोस्ट नहीं करता। लाइनें जाँचकर आप ही पोस्ट करते हैं।', 'दो नियम अलग बात कहें तो लाइन आपके लिए छोड़ दी जाती है।'],
      },
    },
  }),
  webEntry({
    id: 'web.statement.parties',
    category: 'banking',
    route: '/statement/parties',
    allOf: VIEW,
    related: ['web.statement.transactions'],
    en: {
      title: 'Bank statement parties',
      description: 'See the parties found in your statements, link them to Masters or merge duplicates.',
      synonyms: [
        'statement parties',
        'bank parties',
        'link party to customer',
        'merge parties',
        'unidentified bank parties',
        'party name mapping',
      ],
      guide: {
        steps: [
          'Open Bank statements from Banking in the left menu, then the Parties tab.',
          'Find a party in the list. The Linked to column shows whether it is tied to a Masters customer or supplier.',
          'Open the party and choose Link to tie it to an existing customer or supplier, or Add to Masters to create one.',
          'If two names are the same party, choose Merge into and pick the one to keep.',
          'Use Rename to correct the name.',
        ],
        tips: ['Merging cannot be undone.', 'Use Export to download a party ledger as Excel or CSV.'],
      },
    },
    hi: {
      title: 'बैंक स्टेटमेंट पार्टियाँ',
      description: 'स्टेटमेंट में मिली पार्टियाँ देखें, “मास्टर” से जोड़ें या दोहराव मिलाएँ।',
      synonyms: ['स्टेटमेंट पार्टियाँ', 'बैंक पार्टी', 'party merge karo', 'party link karo', 'bank party mapping'],
      guide: {
        steps: [
          'बाएँ मेन्यू में “बैंकिंग” के नीचे “बैंक स्टेटमेंट” खोलें, फिर “पार्टियाँ” टैब।',
          'सूची में पार्टी खोजें। “किससे जुड़ी है” कॉलम बताता है कि वह “मास्टर” से जुड़ी है या नहीं।',
          'पार्टी खोलकर “जोड़ें” से मौजूदा ग्राहक या सप्लायर से जोड़ें, या “मास्टर में जोड़ें” से नया बनाएँ।',
          'दो नाम एक ही पार्टी हों तो “इसमें मिलाएँ” चुनकर रखने वाली पार्टी चुनें।',
          'नाम सुधारने के लिए “नाम बदलें” दबाएँ।',
        ],
        tips: ['मर्ज वापस नहीं होता।'],
      },
    },
  }),
];
