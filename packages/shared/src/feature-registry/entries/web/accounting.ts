import { webEntry } from './define.js';
import { PROFIT_VIEW_KEYS } from '../../../reports/access.js';
import type { FeatureEntry } from '../../types.js';

const AV = ['accounting.view'];
const REPORT = ['accounting.view', 'reports.view'];
// Ledgers and Trial balance show profit figures, so they need the profit keys too (Q-RPT-01 A).
const PROFIT_REPORT = [...new Set([...REPORT, ...PROFIT_VIEW_KEYS])];
const REVIEW_TIP_EN = 'If your company sends documents for review, Post becomes Submit for review.';
const REVIEW_TIP_HI = 'अगर आपकी कंपनी में समीक्षा चालू है तो “पोस्ट करें” की जगह “समीक्षा के लिए जमा करें” दिखता है।';

export const accountingEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.accounting.vouchers',
    category: 'accounting',
    route: '/accounting/vouchers',
    allOf: AV,
    related: ['web.accounting.voucher.create', 'web.accounting.dayBook', 'web.accounting.ledgers'],
    en: {
      title: 'Vouchers',
      description: 'Journal, payment, receipt and contra entries, with status and amount.',
      synonyms: ['voucher list', 'journal list', 'journal vouchers', 'accounting entries', 'all vouchers'],
      guide: {
        steps: [
          'Open Accounting from the left menu. Vouchers is the first tab.',
          'Switch between Posted, Drafts and Voided.',
          'Filter by type and dates, or search by number or narration.',
          'Open a voucher to view it, see its history, edit, void or reverse it.',
        ],
        tips: ['Voided vouchers stay in the day book, marked as voided.'],
      },
    },
    hi: {
      title: 'वाउचर',
      description: 'जर्नल, भुगतान, रसीद और कॉन्ट्रा एंट्री, स्थिति और राशि के साथ।',
      synonyms: ['वाउचर', 'voucher list', 'journal entries list', 'वाउचर सूची'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “लेखा” खोलें। “वाउचर” पहला टैब है।',
          '“पोस्ट किया गया”, “ड्राफ़्ट” और “निरस्त” के बीच बदलें।',
          'प्रकार और तारीख से फ़िल्टर करें, या नंबर और विवरण से खोजें।',
          'वाउचर खोलकर देखें, इतिहास देखें, बदलें, “निरस्त करें” या “उलटें” चुनें।',
        ],
        tips: ['निरस्त हुए वाउचर डे बुक में “निरस्त” चिह्न के साथ रहते हैं।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.voucher.create',
    kind: 'action',
    category: 'accounting',
    route: '/accounting/vouchers/new',
    allOf: ['accounting.view', 'accounting.create'],
    suggested: true,
    related: ['web.accounting.vouchers', 'web.accounting.ledgerMasters'],
    en: {
      title: 'New voucher',
      description: 'Enter a journal, payment, receipt or contra voucher by balancing debit and credit lines.',
      synonyms: ['journal entry', 'JV', 'manual voucher', 'adjustment entry', 'create journal', 'new journal voucher', 'enter voucher'],
      guide: {
        steps: [
          'Choose New voucher on the Vouchers tab.',
          'Pick the Voucher type and the Date.',
          'Add lines: choose a Ledger and type the Debit or Credit amount.',
          'Make the difference zero. The Balanced chip shows when it is.',
          'Choose Save draft, or Save and post to enter it in the books.',
        ],
        tips: ['Tab moves between cells. Press ? for all keyboard shortcuts.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया वाउचर',
      description: 'डेबिट और क्रेडिट लाइनें बराबर करके जर्नल, भुगतान, रसीद या कॉन्ट्रा वाउचर दर्ज करें।',
      synonyms: ['जर्नल', 'rozkird', 'journal entry', 'वाउचर बनाओ', 'jv entry'],
      guide: {
        steps: [
          '“वाउचर” टैब पर “नया वाउचर” दबाएँ।',
          '“वाउचर प्रकार” और “तारीख” चुनें।',
          'लाइनें जोड़ें: “लेजर” चुनें और “डेबिट” या “क्रेडिट” राशि डालें।',
          'अंतर शून्य करें। बराबर होने पर “संतुलित” चिह्न दिखता है।',
          '“ड्राफ़्ट सहेजें” दबाएँ, या बही में चढ़ाने के लिए “सहेजें और पोस्ट करें”।',
        ],
        tips: ['Tab से अगले खाने में जाएँ। सभी शॉर्टकट के लिए ? दबाएँ।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.auditLock',
    category: 'accounting',
    route: '/accounting/settings?view=audit-lock',
    allOf: AV,
    related: ['web.accounting.settings'],
    en: {
      title: 'Auditor’s lock',
      description: 'Lock audited books, one ledger or one voucher with a separate password.',
      synonyms: ['audit lock', 'lock audited accounts', 'audit password', 'freeze books', 'lock voucher', 'auditor password'],
      guide: {
        steps: [
          'Open Accounting, then Settings, and find Auditor’s lock.',
          'Choose Set audit password. Let the auditor type it.',
          'Choose Lock as audited. Pick All books or One ledger, and the date to lock through.',
          'Type the audit password and choose Lock.',
          'To change something later, choose Open next to it and type the password.',
        ],
        tips: ['To lock a single voucher, open it and choose Lock as audited.'],
      },
    },
    hi: {
      title: 'ऑडिटर का लॉक',
      description: 'ऑडिट की हुई बही, एक लेजर या एक वाउचर को अलग पासवर्ड से बंद करें।',
      synonyms: ['ऑडिट लॉक', 'audit lock', 'ऑडिट पासवर्ड', 'बही बंद करो', 'वाउचर लॉक'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “सेटिंग्स”, और “ऑडिटर का लॉक” देखें।',
          '“ऑडिट पासवर्ड तय करें” दबाएँ। पासवर्ड ऑडिटर को डालने दें।',
          '“ऑडिट के तौर पर बंद करें” दबाएँ। “पूरी बही” या “एक लेजर” चुनें, और तारीख डालें।',
          'ऑडिट पासवर्ड डालें और “बंद करें” दबाएँ।',
          'बाद में कुछ बदलना हो तो उसके आगे “खोलें” दबाएँ और पासवर्ड डालें।',
        ],
        tips: ['एक वाउचर बंद करने के लिए उसे खोलें और “ऑडिट के तौर पर बंद करें” दबाएँ।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.memos',
    category: 'accounting',
    route: '/accounting/memos',
    aliasRoutes: ['/accounting/memos/new'],
    allOf: AV,
    related: ['web.accounting.vouchers', 'web.banking.cheques'],
    en: {
      title: 'Memo entries',
      description: 'Entries noted down that are not in the books yet, with a reminder date.',
      synonyms: ['memorandum voucher', 'memo voucher', 'provisional entry', 'reminder entry', 'suspense note', 'optional voucher'],
      guide: {
        steps: [
          'Open Accounting, then Memo entries.',
          'Choose New memo entry, and set Remind me on if you want a reminder.',
          'Add the debit and credit lines, then choose Save memo.',
          'When it really happens, open it and choose Put in the books. Check the draft voucher and post it.',
        ],
        tips: ['A memo entry changes no balance and no report.'],
      },
    },
    hi: {
      title: 'मेमो एंट्री',
      description: 'लिखी हुई एंट्री जो अभी बही में नहीं है, याद दिलाने की तारीख के साथ।',
      synonyms: ['मेमोरेंडम वाउचर', 'memo voucher', 'याद दिलाने वाली एंट्री', 'memorandum'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “मेमो एंट्री”।',
          '“नई मेमो एंट्री” दबाएँ, और चाहें तो “याद दिलाने की तारीख” डालें।',
          'डेबिट और क्रेडिट की लाइनें जोड़ें, फिर “मेमो सहेजें” दबाएँ।',
          'जब सच में लेन-देन हो, इसे खोलकर “बही में डालें” दबाएँ। ड्राफ़्ट वाउचर देखकर पोस्ट करें।',
        ],
        tips: ['मेमो एंट्री से कोई बैलेंस या रिपोर्ट नहीं बदलती।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.dayBook',
    category: 'accounting',
    route: '/accounting/day-book',
    allOf: REPORT,
    related: ['web.accounting.vouchers', 'web.accounting.trialBalance'],
    en: {
      title: 'Day book',
      description: 'Every voucher in a date range, with all its lines, in date order.',
      synonyms: ['day book', 'daily transactions', 'roznamcha', 'daybook', 'all transactions by date'],
      guide: {
        steps: [
          'Open Accounting, then Day book.',
          'Pick a date range, or use a preset like This month.',
          'Read each voucher with its debit and credit lines.',
          'Turn on Show voided if you also want cancelled entries.',
        ],
        tips: ['Totals at the bottom show debit and credit for the range.'],
      },
    },
    hi: {
      title: 'डे बुक',
      description: 'किसी तारीख सीमा के हर वाउचर और उसकी सभी लाइनें, तारीख के क्रम में।',
      synonyms: ['रोज़नामचा', 'roznamcha', 'डे बुक', 'daily entries'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “डे बुक”।',
          'तारीख सीमा चुनें, या “यह महीना” जैसा प्रीसेट लें।',
          'हर वाउचर को उसकी डेबिट और क्रेडिट लाइनों के साथ पढ़ें।',
          'रद्द एंट्री भी चाहिए तो “निरस्त भी दिखाएँ” चालू करें।',
        ],
        tips: ['नीचे का कुल उस सीमा का डेबिट और क्रेडिट दिखाता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.ledgers',
    category: 'accounting',
    route: '/accounting/ledgers',
    allOf: PROFIT_REPORT,
    related: ['web.accounting.trialBalance', 'web.accounting.ledgerMasters', 'web.accounting.dayBook'],
    en: {
      title: 'Ledgers',
      description: 'Balance of every ledger as of a date. Open one for its full statement.',
      synonyms: ['ledger statement', 'account statement', 'ledger report', 'khata dekho', 'party ledger', 'ledger balances', 'statement of account'],
      guide: {
        steps: [
          'Open Accounting, then Ledgers.',
          'Pick the As of date and search for a ledger.',
          'Turn on Hide zero balances to shorten the list.',
          'Open a ledger to see every entry with a running balance.',
          'Change the date range on the statement to look at another period.',
        ],
        tips: ['To create or edit a ledger, use Masters, Ledgers.'],
      },
    },
    hi: {
      title: 'लेजर',
      description: 'किसी तारीख तक हर लेजर का शेष। पूरा स्टेटमेंट देखने के लिए एक खोलें।',
      synonyms: ['खाता बही', 'bahi khata', 'khata dekho', 'लेजर स्टेटमेंट', 'party khata'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “लेजर”।',
          '“इस तारीख तक” तारीख चुनें और लेजर खोजें।',
          'सूची छोटी करने के लिए “शून्य शेष छिपाएँ” चालू करें।',
          'लेजर खोलकर हर एंट्री और चालू शेष देखें।',
          'दूसरी अवधि देखने के लिए स्टेटमेंट पर तारीख सीमा बदलें।',
        ],
        tips: ['लेजर बनाने या बदलने के लिए “मास्टर” के “लेजर” में जाएँ।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.trialBalance',
    category: 'accounting',
    route: '/accounting/trial-balance',
    allOf: PROFIT_REPORT,
    related: ['web.accounting.ledgers', 'web.accounting.dayBook'],
    en: {
      title: 'Trial balance',
      description: 'Opening, debit, credit and closing balance of every account, by group or by ledger.',
      synonyms: ['trial balance', 'TB', 'balances of all accounts', 'trial bal', 'account balances summary'],
      guide: {
        steps: [
          'Open Accounting, then Trial balance.',
          'Pick the date range.',
          'Switch between By group and By ledger.',
          'Expand a group to see the ledgers inside it.',
          'Check the footer: it says Balanced when debits equal credits.',
        ],
        tips: ['Turn on Show zero balances to include empty accounts.'],
      },
    },
    hi: {
      title: 'ट्रायल बैलेंस',
      description: 'हर खाते का शुरुआती, डेबिट, क्रेडिट और अंतिम शेष, समूह या लेजर के हिसाब से।',
      synonyms: ['ट्रायल बैलेंस', 'trial balance', 'तलपट', 'sabhi khate ka balance'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “ट्रायल बैलेंस”।',
          'तारीख सीमा चुनें।',
          '“समूह के अनुसार” और “लेजर के अनुसार” के बीच बदलें।',
          'किसी समूह को खोलकर उसके लेजर देखें।',
          'नीचे देखें: डेबिट और क्रेडिट बराबर हों तो “संतुलित” लिखा आता है।',
        ],
        tips: ['खाली खाते भी देखने के लिए “शून्य शेष दिखाएँ” चालू करें।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.settings',
    category: 'accounting',
    route: '/accounting/settings',
    allOf: AV,
    related: ['web.accounting.vouchers', 'web.settings.numbering'],
    en: {
      title: 'Accounting settings',
      description: 'Books start date, financial years and the period lock that closes past entries.',
      synonyms: ['period lock', 'lock books', 'financial year', 'books beginning', 'books start date', 'close period'],
      guide: {
        steps: [
          'Open Accounting, then Settings.',
          'Check the Books start date. It is fixed once a voucher is posted.',
          'Review the Financial years list.',
          'Under Period lock, choose Change lock and pick the date to lock through.',
        ],
        tips: ['Only someone who can approve entries can change the lock.', 'Nothing dated on or before the lock can change.'],
      },
    },
    hi: {
      title: 'अकाउंटिंग सेटिंग',
      description: 'बही शुरू होने की तारीख, वित्त वर्ष और पिछली एंट्री बंद करने वाला पीरियड लॉक।',
      synonyms: ['पीरियड लॉक', 'period lock', 'वित्त वर्ष', 'books lock karo'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “सेटिंग”।',
          '“बही शुरू होने की तारीख” देखें। वाउचर पोस्ट होने के बाद यह बदलती नहीं।',
          '“वित्त वर्ष” की सूची देखें।',
          '“अवधि लॉक” में “लॉक बदलें” दबाकर लॉक की तारीख चुनें।',
        ],
        tips: ['लॉक सिर्फ़ वही बदल सकता है जो एंट्री मंज़ूर कर सके।', 'लॉक की तारीख या उससे पहले की कोई चीज़ नहीं बदलती।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.yearEnd',
    category: 'accounting',
    route: '/accounting/year-end',
    allOf: AV,
    related: ['web.accounting.trialBalance', 'web.accounting.reopenYear', 'web.reports.itrPack'],
    en: {
      title: 'Year-end closing',
      description: 'Check a finished financial year, move its profit to capital or reserves, and lock it.',
      synonyms: [
        'year end closing',
        'year-end',
        'close financial year',
        'close the year',
        'close books',
        'books closing',
        'financial year closing',
        'FY close',
        'carry forward balances',
        'carry forward',
        'opening balances for next year',
        'new financial year',
        'transfer profit to capital',
        'profit transfer',
        'closing entries',
        'lock financial year',
        'year closing checklist',
        'split year',
      ],
      guide: {
        steps: [
          'Open Accounting, then Year end.',
          'Pick the year and choose Start closing.',
          'Fix everything under Must fix.',
          'Read each warning and tick Reviewed.',
          'Check where the profit goes. For partners, enter each share.',
          'Type the year to confirm and choose Close year. Then export the ITR working papers.',
        ],
        tips: ['Only the latest closed year can be reopened.', 'If an accounting firm manages your books, they close the year.'],
      },
    },
    hi: {
      title: 'वर्ष समापन',
      description: 'पूरा हुआ वित्त वर्ष जाँचें, उसका लाभ पूंजी या रिज़र्व में ले जाएँ और उसे लॉक करें।',
      synonyms: ['वर्ष समापन', 'साल बंद करें', 'खाते बंद करना', 'बही बंद करना', 'नया वित्तीय वर्ष', 'लाभ पूंजी में', 'saal band karna', 'year closing', 'carry forward'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर वर्ष समापन।',
          'वर्ष चुनें और समापन शुरू करें।',
          'जो ठीक करना ज़रूरी है, वह सब ठीक करें।',
          'हर चेतावनी पढ़ें और “देख लिया” पर टिक करें।',
          'देखें कि लाभ कहाँ जाएगा। पार्टनर हों तो हर एक का हिस्सा भरें।',
          'पक्का करने के लिए वर्ष लिखें और वर्ष बंद करें। फिर ITR वर्किंग पेपर एक्सपोर्ट करें।',
        ],
        tips: ['सिर्फ़ आखिरी बंद वर्ष दोबारा खुल सकता है।', 'अगर आपकी बही अकाउंटिंग फ़र्म देखती है, तो वर्ष वही बंद करती है।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.reopenYear',
    category: 'accounting',
    kind: 'action',
    route: '/accounting/year-end?reopen=1',
    allOf: ['accounting.view', 'accounting.approve'],
    related: ['web.accounting.yearEnd', 'web.accounting.settings'],
    en: {
      title: 'Reopen a closed year',
      description: 'Open a closed financial year again to correct something. The closing journal is cancelled.',
      synonyms: ['reopen year', 'reopen financial year', 'unlock year', 'unlock books', 'undo year end', 'open closed year'],
      guide: {
        steps: ['Open Accounting, then Year end.', 'Find the latest closed year and choose Reopen.', 'Enter the reason and confirm.', 'Make the correction, then close the year again.'],
        tips: ['Only the latest closed year can be reopened.'],
      },
    },
    hi: {
      title: 'बंद वर्ष दोबारा खोलें',
      description: 'सुधार के लिए बंद वित्त वर्ष फिर से खोलें। समापन जर्नल रद्द हो जाता है।',
      synonyms: ['साल दोबारा खोलें', 'वर्ष फिर से खोलें', 'unlock year'],
      guide: {
        steps: ['“लेखा” खोलें, फिर वर्ष समापन।', 'आखिरी बंद वर्ष ढूँढें और दोबारा खोलें।', 'कारण लिखें और पक्का करें।', 'सुधार करें, फिर वर्ष दोबारा बंद करें।'],
        tips: ['सिर्फ़ आखिरी बंद वर्ष दोबारा खुल सकता है।'],
      },
    },
  }),
];
