import { webEntry } from './define.js';
import { PROFIT_VIEW_KEYS } from '../../../reports/access.js';
import type { FeatureEntry } from '../../types.js';

const RV = ['reports.view'];
// Profit and Loss and the Balance Sheet show profit figures, so they need the profit keys as well (Q-RPT-01 A).
const PROFIT = [...PROFIT_VIEW_KEYS];

/** T-1722: the books and financial statements. Each was a planned report entry before its page existed. */
export const reportsBooksEntries: FeatureEntry[] = [
  {
    ...webEntry({
      id: 'web.reports.cash_book',
      category: 'reports',
      route: '/reports/cash-book',
      allOf: RV,
      related: ['web.reports.bank_book', 'web.accounting.dayBook', 'web.accounting.trialBalance'],
      en: {
        title: 'Cash book',
        description: 'Every cash receipt and payment with a running cash balance.',
        synonyms: ['cash book', 'cashbook', 'cash register', 'cash in hand report', 'cash transactions'],
        guide: {
          steps: [
            'Open Reports, then Cash book.',
            'Pick a period, or a preset like This month.',
            'Leave Cash ledger on All cash ledgers, or pick one cash ledger.',
            'Read receipts, payments and the running balance. Click a number to open the voucher.',
            'Use Export for Excel or PDF, or Print.',
          ],
          tips: ['The first row is the opening balance and the last rows are the period total and closing balance.'],
        },
      },
      hi: {
        title: 'कैश बुक',
        description: 'हर नकद आमद और भुगतान, चालू नकद शेष के साथ।',
        synonyms: ['कैश बुक', 'cash book', 'नकद बही', 'roknaad'],
        guide: {
          steps: [
            '“रिपोर्ट” खोलें, फिर “कैश बुक”।',
            'अवधि चुनें, या “यह महीना” जैसा प्रीसेट लें।',
            '“कैश लेजर” को सभी कैश लेजर पर रखें, या एक कैश लेजर चुनें।',
            'प्राप्ति, भुगतान और चालू शेष पढ़ें। वाउचर खोलने के लिए नंबर दबाएँ।',
            'Excel या PDF के लिए “एक्सपोर्ट”, या “प्रिंट” दबाएँ।',
          ],
          tips: ['पहली पंक्ति प्रारंभिक शेष है और आख़िरी पंक्तियाँ अवधि का कुल और अंतिम शेष हैं।'],
        },
      },
    }),
    kind: 'report',
    reportKey: 'cash_book',
  },
  {
    ...webEntry({
      id: 'web.reports.bank_book',
      category: 'reports',
      route: '/reports/bank-book',
      allOf: RV,
      related: ['web.reports.cash_book', 'web.accounting.ledgers'],
      en: {
        title: 'Bank book',
        description: 'Every entry on a bank account with a running balance.',
        synonyms: ['bank book', 'bankbook', 'bank ledger report', 'bank transactions report', 'bank statement from books'],
        guide: {
          steps: [
            'Open Reports, then Bank book.',
            'Choose the bank account from the Bank account filter.',
            'Pick a period.',
            'Read receipts, payments and the running balance. Click a number to open the voucher.',
            'Use Export for Excel or PDF, or Print.',
          ],
          tips: ['This is your books. To match it with the bank statement, use Banking, then Reconciliation.'],
        },
      },
      hi: {
        title: 'बैंक बुक',
        description: 'बैंक खाते की हर एंट्री, चालू शेष के साथ।',
        synonyms: ['बैंक बुक', 'bank book', 'बैंक बही', 'bank khata report'],
        guide: {
          steps: [
            '“रिपोर्ट” खोलें, फिर “बैंक बुक”।',
            '“बैंक खाता” फ़िल्टर से बैंक खाता चुनें।',
            'अवधि चुनें।',
            'प्राप्ति, भुगतान और चालू शेष पढ़ें। वाउचर खोलने के लिए नंबर दबाएँ।',
            'Excel या PDF के लिए “एक्सपोर्ट”, या “प्रिंट” दबाएँ।',
          ],
          tips: ['यह आपकी बहियों का हिसाब है। बैंक स्टेटमेंट से मिलान के लिए “बैंकिंग” में “मिलान” खोलें।'],
        },
      },
    }),
    kind: 'report',
    reportKey: 'bank_book',
  },
  {
    ...webEntry({
      id: 'web.reports.journal_register',
      category: 'reports',
      route: '/reports/journal-register',
      allOf: RV,
      related: ['web.accounting.dayBook', 'web.accounting.vouchers'],
      en: {
        title: 'Journal register',
        description: 'A register of journal vouchers over a period.',
        synonyms: ['journal register', 'journal report', 'journal book', 'JV register'],
        guide: {
          steps: [
            'Open Reports, then Journal register.',
            'Pick a period. Voucher type starts on Journal; change it to see other vouchers.',
            'Turn on Include voided if you also want cancelled vouchers.',
            'Read each voucher with its debit and credit lines. Click a ledger to open its statement.',
          ],
          tips: ['Voided vouchers are struck through and left out of the totals.'],
        },
      },
      hi: {
        title: 'जर्नल रजिस्टर',
        description: 'किसी अवधि के जर्नल वाउचर का रजिस्टर।',
        synonyms: ['जर्नल रजिस्टर', 'journal register', 'jv list', 'journal bahi'],
        guide: {
          steps: [
            '“रिपोर्ट” खोलें, फिर “जर्नल रजिस्टर”।',
            'अवधि चुनें। “वाउचर प्रकार” शुरू में “जर्नल” होता है; दूसरे वाउचर देखने के लिए बदलें।',
            'रद्द वाउचर भी चाहिए तो “रद्द वाउचर शामिल करें” चालू करें।',
            'हर वाउचर को डेबिट और क्रेडिट लाइनों के साथ पढ़ें। स्टेटमेंट के लिए लेजर दबाएँ।',
          ],
          tips: ['रद्द वाउचर पर लकीर होती है और वे कुल में नहीं जुड़ते।'],
        },
      },
    }),
    kind: 'report',
    reportKey: 'journal_register',
  },
  {
    ...webEntry({
      id: 'web.reports.profit_and_loss',
      category: 'reports',
      route: '/reports/profit-and-loss',
      allOf: PROFIT,
      related: ['web.reports.balance_sheet', 'web.accounting.trialBalance'],
      en: {
        title: 'Profit and loss',
        description: 'Income less expenses for a period, grouped the way accountants read it.',
        synonyms: ['profit and loss', 'P&L', 'PnL', 'income statement', 'munafa nuksan', 'profit report', 'profit loss account'],
        guide: {
          steps: [
            'Open Reports, then Profit and loss.',
            'Pick a period inside one financial year; This FY is the default.',
            'Read the Trading account, then the Profit and Loss account. Open a group to see its ledgers.',
            'Turn on Monthly columns to see each month beside the total.',
            'Click a ledger to open its statement for the same period. Use Export or Print.',
          ],
          tips: ['Opening and closing stock come from the stock valuation; they are not posted entries.', 'Gross profit and net profit are written as Profit or Loss, not only coloured.'],
        },
      },
      hi: {
        title: 'लाभ हानि खाता',
        description: 'किसी अवधि की आय में से खर्च घटाकर मुनाफ़ा या नुकसान।',
        synonyms: ['लाभ हानि खाता', 'munafa nuksan', 'profit loss', 'मुनाफ़ा नुकसान'],
        guide: {
          steps: [
            '“रिपोर्ट” खोलें, फिर “लाभ-हानि”।',
            'एक ही वित्त वर्ष के भीतर अवधि चुनें; “यह वित्त वर्ष” पहले से चुना होता है।',
            'पहले “ट्रेडिंग खाता”, फिर लाभ-हानि खाता पढ़ें। लेजर देखने के लिए ग्रुप खोलें।',
            'हर महीना कुल के साथ देखने के लिए “मासिक कॉलम” चालू करें।',
            'उसी अवधि का स्टेटमेंट खोलने के लिए लेजर दबाएँ। “एक्सपोर्ट” या “प्रिंट” दबाएँ।',
          ],
          tips: ['प्रारंभिक और अंतिम स्टॉक स्टॉक मूल्यांकन से आते हैं; वे पोस्ट की गई एंट्री नहीं हैं।', 'सकल और शुद्ध लाभ पर “लाभ” या “हानि” लिखा होता है, सिर्फ़ रंग नहीं।'],
        },
      },
    }),
    kind: 'report',
    reportKey: 'profit_and_loss',
  },
  {
    ...webEntry({
      id: 'web.reports.balance_sheet',
      category: 'reports',
      route: '/reports/balance-sheet',
      allOf: PROFIT,
      related: ['web.reports.profit_and_loss', 'web.accounting.trialBalance'],
      en: {
        title: 'Balance sheet',
        description: 'What the business owns and owes on a date: assets, liabilities and capital.',
        synonyms: ['balance sheet', 'BS', 'financial position', 'assets and liabilities', 'statement of financial position'],
        guide: {
          steps: [
            'Open Reports, then Balance sheet.',
            'Pick the As on date. It starts on today.',
            'Read Liabilities on one side and Assets on the other. Open a group to see its ledgers.',
            'Choose a Compare with date to see two dates side by side.',
            'Use Export or Print.',
          ],
          tips: ['The Profit and Loss A/c block shows previous years and the current period.', 'Closing stock comes from the stock valuation.'],
        },
      },
      hi: {
        title: 'तुलन पत्र',
        description: 'किसी तारीख पर कारोबार के पास क्या है और क्या देना है: संपत्ति, देनदारी और पूँजी।',
        synonyms: ['तुलन पत्र', 'balance sheet', 'बैलेंस शीट', 'sampatti aur dena'],
        guide: {
          steps: [
            '“रिपोर्ट” खोलें, फिर “बैलेंस शीट”।',
            '“तारीख तक” तारीख चुनें। यह आज की तारीख से शुरू होती है।',
            'एक तरफ़ “देनदारियाँ” और दूसरी तरफ़ “संपत्तियाँ” पढ़ें। लेजर देखने के लिए ग्रुप खोलें।',
            'दो तारीखें साथ-साथ देखने के लिए “तुलना करें” तारीख चुनें।',
            '“एक्सपोर्ट” या “प्रिंट” दबाएँ।',
          ],
          tips: ['लाभ-हानि खाते के ब्लॉक में पिछले वर्ष और वर्तमान अवधि दिखती है।', 'अंतिम स्टॉक स्टॉक मूल्यांकन से आता है।'],
        },
      },
    }),
    kind: 'report',
    reportKey: 'balance_sheet',
  },
  {
    ...webEntry({
      id: 'web.reports.balance_sheet_ca',
      category: 'reports',
      route: '/reports/balance-sheet-ca',
      allOf: PROFIT,
      related: ['web.reports.balance_sheet', 'web.reports.profit_and_loss'],
      en: {
        title: 'Balance sheet (CA format)',
        description: 'The balance sheet in the layout ICAI advises for proprietors and partnerships, with notes and last year beside it.',
        synonyms: ['CA format balance sheet', 'ICAI format', 'notes to accounts', 'non-corporate financial statements', 'partnership balance sheet', 'proprietor balance sheet'],
        guide: {
          steps: [
            'Open Reports, then Balance sheet (CA format).',
            'Pick the financial year.',
            'Read what your CA should check at the top.',
            'If a ledger is on the wrong line, press Move a ledger and choose the right one.',
            'Press Write notes for the accounting policies, loan terms and other notes the books cannot fill in.',
            'Use Export or Print. The file holds the statement and all its notes.',
          ],
          tips: ['Moving a ledger changes only this statement, never the books.', 'Have a Chartered Accountant check it before you use it.'],
        },
      },
      hi: {
        title: 'बैलेंस शीट (CA प्रारूप)',
        description: 'एकल स्वामी और साझेदारी के लिए ICAI के सुझाए प्रारूप में बैलेंस शीट, टिप्पणियों और पिछले वर्ष के साथ।',
        synonyms: ['CA प्रारूप', 'ICAI प्रारूप', 'खातों की टिप्पणियाँ', 'saajhedari balance sheet', 'CA format wali balance sheet'],
        guide: {
          steps: [
            '“रिपोर्ट” खोलें, फिर बैलेंस शीट (CA प्रारूप)।',
            'वित्तीय वर्ष चुनें।',
            'सबसे ऊपर पढ़ें कि आपके CA को क्या जाँचना चाहिए।',
            'कोई लेजर गलत मद में हो तो लेजर बदलें दबाकर सही मद चुनें।',
            'लेखांकन नीतियाँ, ऋण की शर्तें और अन्य टिप्पणियाँ भरने के लिए टिप्पणियाँ लिखें दबाएँ।',
            '“एक्सपोर्ट” या “प्रिंट” दबाएँ। फ़ाइल में बैलेंस शीट और सभी टिप्पणियाँ होती हैं।',
          ],
          tips: ['लेजर बदलने से केवल यह बैलेंस शीट बदलती है, बहीखाते नहीं।', 'उपयोग से पहले चार्टर्ड अकाउंटेंट से जाँच कराएँ।'],
        },
      },
    }),
    kind: 'report',
    reportKey: 'balance_sheet_ca',
  },
  {
    ...webEntry({
      id: 'web.reports.cash_flow',
      category: 'reports',
      route: '/reports/cash-flow',
      allOf: PROFIT,
      related: ['web.reports.profit_and_loss', 'web.reports.balance_sheet', 'web.accounting.ledgers'],
      en: {
        title: 'Cash flow',
        description: 'Where cash came from and where it went in a period, split into operating, investing and financing.',
        synonyms: ['cash flow', 'cash flow statement', 'cashflow', 'fund flow', 'funds flow', 'operating cash flow', 'cash flow statement indirect', 'AS 3 cash flow'],
        guide: {
          steps: [
            'Open Reports, then Cash flow.',
            'Pick a period inside one financial year; This FY is the default.',
            'Read Operating, Investing and Financing, then the net change and the opening and closing cash.',
            'Open a line such as Sundry Debtors to see its ledgers, and click a ledger to open its statement for the same period.',
            'If a depreciation ledger is not added back, open Masters, Ledgers and tick Non-cash expense on it.',
            'Use Export for Excel or PDF, or Print.',
          ],
          tips: ['Cash means cash plus bank, minus bank overdraft or cash credit; an overdraft counts as negative cash.', 'Amounts in brackets are cash going out.'],
        },
      },
      hi: {
        title: 'नकद प्रवाह',
        description: 'किसी अवधि में नकद कहाँ से आया और कहाँ गया, परिचालन, निवेश और वित्तपोषण में बाँटकर।',
        synonyms: ['नकद प्रवाह', 'नकदी प्रवाह विवरण', 'cash flow', 'paisa kahan gaya', 'cashflow statement', 'fund flow'],
        guide: {
          steps: [
            '“रिपोर्ट” खोलें, फिर “नकद प्रवाह”।',
            'एक ही वित्त वर्ष के भीतर अवधि चुनें; “यह वित्त वर्ष” पहले से चुना होता है।',
            'परिचालन, निवेश और वित्तपोषण पढ़ें, फिर शुद्ध परिवर्तन और शुरुआती व अंतिम नकद देखें।',
            'Sundry Debtors जैसी पंक्ति खोलकर उसके लेजर देखें, और उसी अवधि का स्टेटमेंट खोलने के लिए लेजर दबाएँ।',
            'मूल्यह्रास खाता वापस नहीं जुड़ा हो तो “मास्टर”, “लेजर” खोलकर उस पर “गैर-नकद व्यय” चुनें।',
            'Excel या PDF के लिए “एक्सपोर्ट”, या “प्रिंट” दबाएँ।',
          ],
          tips: ['नकद का अर्थ नकद और बैंक, घटाकर बैंक ओवरड्राफ्ट या कैश क्रेडिट; ओवरड्राफ्ट ऋणात्मक नकद माना जाता है।', 'कोष्ठक में राशि का अर्थ है नकद बाहर गया।'],
        },
      },
    }),
    kind: 'report',
    reportKey: 'cash_flow',
  },
  webEntry({
    id: 'web.reports.itrPack',
    category: 'reports',
    route: '/reports/itr-pack',
    allOf: ['reports.export', 'accounting.view'],
    related: ['web.accounting.yearEnd', 'web.reports.statementCategorySummary', 'web.reports.interestChargesSummary'],
    en: {
      title: 'ITR working papers',
      description: 'One Excel workbook for the year: final accounts, schedules, ledgers and summaries for the income-tax return.',
      synonyms: ['ITR working papers', 'ITR pack', 'ITR excel', 'income tax return working', 'income tax papers', 'ITR data', 'data for ITR', 'books for ITR', 'year end pack', 'final accounts excel', 'annual accounts export', 'CA working file', 'computation working', 'tax filing support', 'export full year'],
      guide: {
        steps: ['Open Reports, then ITR working papers.', 'Choose the financial year.', 'Read whether the workbook is Final or Provisional.', 'Untick sheets you do not need and check the interest ledgers.', 'Choose Download workbook and confirm.'],
        tips: ['Close the year first for a final workbook.', 'Filing is done on the Income Tax portal; this file prepares it.'],
      },
    },
    hi: {
      title: 'ITR वर्किंग पेपर',
      description: 'साल की एक Excel वर्कबुक: आयकर रिटर्न के लिए अंतिम खाते, अनुसूचियाँ, लेजर और सारांश।',
      synonyms: ['आयकर रिटर्न', 'आईटीआर', 'ITR के कागज़', 'income tax ka data', 'सालाना खाते', 'final accounts', 'ITR excel'],
      guide: {
        steps: ['“रिपोर्ट” खोलें, फिर ITR वर्किंग पेपर।', 'वित्त वर्ष चुनें।', 'देखें कि वर्कबुक अंतिम है या अनंतिम।', 'जो शीट नहीं चाहिए उनसे टिक हटाएँ और ब्याज के लेजर जाँचें।', 'वर्कबुक डाउनलोड करें दबाएँ और पक्का करें।'],
        tips: ['अंतिम वर्कबुक के लिए पहले वर्ष बंद करें।', 'फ़ाइलिंग Income Tax पोर्टल पर होती है; यह फ़ाइल उसकी तैयारी है।'],
      },
    },
  }),
  {
    ...webEntry({
    id: 'web.reports.statementCategorySummary',
    category: 'reports',
    route: '/reports/statement-category-summary',
    allOf: ['reports.view', 'statement.view'],
    related: ['web.reports.itrPack', 'web.reports.interestChargesSummary'],
    en: {
      title: 'Statement category summary',
      description: 'Bank transactions totalled by the group you assigned, for any period and bank account.',
      synonyms: ['statement category summary', 'bank statement summary', 'statement group totals', 'party-wise bank summary', 'bank statement analysis', 'grouped statement', 'category wise totals'],
      guide: {
        steps: ['Open Reports, then Statement category summary.', 'Pick the period and, if needed, one bank account.', 'Read the payments, receipts and net of each group.', 'Open Not grouped to assign the lines that are left.'],
        tips: ['Use Export for Excel or PDF.'],
      },
    },
    hi: {
      title: 'स्टेटमेंट श्रेणी सारांश',
      description: 'आपके चुने समूह के अनुसार बैंक लेनदेन का कुल, किसी भी अवधि और बैंक खाते के लिए।',
      synonyms: ['बैंक स्टेटमेंट सारांश', 'statement summary', 'ग्रुप के हिसाब से कुल'],
      guide: {
        steps: ['“रिपोर्ट” खोलें, फिर स्टेटमेंट श्रेणी सारांश।', 'अवधि चुनें और चाहें तो एक बैंक खाता।', 'हर समूह का भुगतान, प्राप्ति और शुद्ध देखें।', 'बची लाइनों को समूह में डालने के लिए “समूह में नहीं” खोलें।'],
        tips: ['Excel या PDF के लिए “एक्सपोर्ट” दबाएँ।'],
      },
    },
  }),
    kind: 'report',
    reportKey: 'statement_category_summary',
  },
  {
    ...webEntry({
    id: 'web.reports.interestChargesSummary',
    category: 'reports',
    route: '/reports/interest-charges-summary',
    allOf: PROFIT,
    related: ['web.reports.itrPack', 'web.accounting.ledgers'],
    en: {
      title: 'Interest and charges summary',
      description: 'Interest and bank charges paid, and interest received, ledger by ledger.',
      synonyms: ['interest summary', 'interest paid', 'interest received', 'bank charges report', 'finance costs', 'loan interest', 'interest and charges'],
      guide: {
        steps: ['Open Reports, then Interest and charges summary.', 'Pick the period.', 'Check the ledgers included. Add or remove any that do not fit.', 'Click a ledger to open its statement.'],
        tips: ['Ledgers are first picked by name, such as interest or bank charges.'],
      },
    },
    hi: {
      title: 'ब्याज और शुल्क सारांश',
      description: 'दिया गया ब्याज और बैंक शुल्क, और मिला ब्याज, लेजर के अनुसार।',
      synonyms: ['ब्याज सारांश', 'बैंक शुल्क', 'interest report'],
      guide: {
        steps: ['“रिपोर्ट” खोलें, फिर ब्याज और शुल्क सारांश।', 'अवधि चुनें।', 'शामिल लेजर जाँचें। जो सही न हो उसे हटाएँ या जोड़ें।', 'स्टेटमेंट खोलने के लिए लेजर दबाएँ।'],
        tips: ['लेजर पहले नाम से चुने जाते हैं, जैसे ब्याज या बैंक शुल्क।'],
      },
    },
  }),
    kind: 'report',
    reportKey: 'interest_charges_summary',
  },
];
