import { webEntry } from './define.js';
import { PROFIT_VIEW_KEYS } from '../../../reports/access.js';
import type { ReportKey } from '../../../reports/catalog.js';
import type { FeatureEntry } from '../../types.js';

const report = (reportKey: ReportKey, input: Parameters<typeof webEntry>[0]): FeatureEntry => ({ ...webEntry(input), kind: 'report', reportKey });

/** T-6701 to T-6705: fund flow, stock speed, interest on late payments and the GST registers. */
export const reportsFundsAndGstEntries: FeatureEntry[] = [
  report('fund_flow', {
    id: 'web.reports.fund_flow',
    category: 'reports',
    route: '/reports/fund-flow',
    allOf: [...PROFIT_VIEW_KEYS],
    related: ['web.reports.cash_flow', 'web.reports.balance_sheet'],
    en: {
      title: 'Fund flow',
      description: 'Where long-term money came from, where it was used, and the change in working capital.',
      synonyms: ['fund flow statement', 'funds flow', 'sources and applications', 'sources and uses of funds', 'working capital change', 'working capital statement', 'funds from operations'],
      guide: {
        steps: [
          'Open Reports, then Fund flow.',
          'Pick a period inside one financial year.',
          'Read where funds came from and where they were used.',
          'Look at the working capital table. Its change equals sources less uses.',
          'Click a ledger to open its statement.',
        ],
        tips: ['For money in the bank and in cash only, open Cash flow.', 'Use Export for Excel or PDF.'],
      },
    },
    hi: {
      title: 'फंड फ्लो',
      description: 'लंबी अवधि का पैसा कहाँ से आया, कहाँ लगा, और कार्यशील पूंजी में बदलाव।',
      synonyms: ['फंड फ्लो', 'fund flow', 'पैसे का स्रोत और उपयोग', 'कार्यशील पूंजी'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “फंड फ्लो”।',
          'एक ही वित्त वर्ष के अंदर की अवधि चुनें।',
          'देखें कि फंड कहाँ से आया और कहाँ लगा।',
          'कार्यशील पूंजी की तालिका देखें। उसका बदलाव स्रोत घटा उपयोग के बराबर है।',
          'स्टेटमेंट खोलने के लिए लेजर दबाएँ।',
        ],
        tips: ['सिर्फ़ बैंक और नकद के लिए “कैश फ्लो” खोलें।', 'Excel या PDF के लिए “एक्सपोर्ट” दबाएँ।'],
      },
    },
  }),
  report('stock_speed', {
    id: 'web.reports.stock_speed',
    category: 'reports',
    route: '/inventory/reports/speed',
    allOf: ['inventory.view'],
    featureGate: 'inventory',
    related: ['web.inventory.stock', 'web.reports.low_stock'],
    en: {
      title: 'Fast and slow stock',
      description: 'How quickly each item goes out, how many days the stock will last, and items that do not move.',
      synonyms: ['fast moving stock', 'slow moving stock', 'non moving items', 'dead stock', 'stock ageing', 'days of stock', 'stock turnover', 'item movement speed', 'moving items'],
      guide: {
        steps: [
          'Open Inventory, then Reports, then Fast and slow.',
          'Pick the period to look at.',
          'Read Out per day and Days it lasts. The slowest items are first.',
          'Choose Not moving to see items that did not go out at all.',
          'Change the day limits if fast or slow means something else for your trade.',
        ],
        tips: ['No money is shown here, so every stock user can open it.', 'Transfers between godowns are not counted as going out.'],
      },
    },
    hi: {
      title: 'तेज़ और धीमा स्टॉक',
      description: 'हर आइटम कितनी जल्दी निकलता है, स्टॉक कितने दिन चलेगा, और कौन से आइटम नहीं बिक रहे।',
      synonyms: ['तेज़ बिकने वाला माल', 'धीमा स्टॉक', 'dead stock', 'slow moving', 'fast moving', 'न बिकने वाला माल'],
      guide: {
        steps: [
          '“इन्वेंटरी” खोलें, फिर “रिपोर्ट”, फिर “तेज़ और धीमा”।',
          'अवधि चुनें।',
          '“रोज़ का निकास” और “कितने दिन चलेगा” पढ़ें। सबसे धीमे आइटम पहले हैं।',
          'जो आइटम बिल्कुल नहीं निकले उन्हें देखने के लिए “नहीं बिक रहा” चुनें।',
          'आपके काम में तेज़ या धीमे का मतलब अलग हो तो दिन बदलें।',
        ],
        tips: ['यहाँ कोई रकम नहीं दिखती, इसलिए हर स्टॉक यूज़र इसे खोल सकता है।', 'गोदामों के बीच का ट्रांसफर नहीं गिना जाता।'],
      },
    },
  }),
  report('late_payment_interest', {
    id: 'web.reports.late_payment_interest',
    category: 'reports',
    route: '/reports/late-payment-interest',
    allOf: ['reports.view'],
    related: ['web.reports.interestChargesSummary'],
    en: {
      title: 'Interest on late payments',
      description: 'What bills paid after their due date cost, at your own yearly rate, for customers and suppliers.',
      synonyms: ['late payment interest', 'overdue interest', 'interest on outstanding', 'interest calculation', 'late fee', 'penal interest', 'interest on due bills', 'interest on receivables', 'interest on payables'],
      guide: {
        steps: [
          'Open Reports, then Interest on late payments.',
          'Under Interest rates, set a yearly rate for everyone and any free days.',
          'Add a different rate for one customer or supplier if you agreed one.',
          'Pick the period. Each late bill shows its days and its interest.',
          'Switch to Suppliers to see what you may be asked to pay.',
        ],
        tips: ['This is a calculation. Nothing is posted.', 'To charge the interest, raise a bill, and ask your accountant about GST on it.'],
      },
    },
    hi: {
      title: 'देर से भुगतान पर ब्याज',
      description: 'तय तारीख के बाद चुकाए बिलों पर आपकी सालाना दर से ब्याज, ग्राहक और सप्लायर दोनों के लिए।',
      synonyms: ['देरी का ब्याज', 'late payment interest', 'बकाया पर ब्याज', 'overdue interest', 'byaj'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “देर से भुगतान पर ब्याज”।',
          '“ब्याज दरें” में सबके लिए सालाना दर और छूट के दिन तय करें।',
          'किसी एक ग्राहक या सप्लायर से अलग दर तय हो तो उसे जोड़ें।',
          'अवधि चुनें। हर देरी वाले बिल के दिन और ब्याज दिखेंगे।',
          'आपसे कितना माँगा जा सकता है यह देखने के लिए “सप्लायर” चुनें।',
        ],
        tips: ['यह सिर्फ़ गणना है। कुछ पोस्ट नहीं होता।', 'ब्याज लेने के लिए बिल बनाएँ, और उस पर GST के बारे में अपने अकाउंटेंट से पूछें।'],
      },
    },
  }),
  report('rcm_register', {
    id: 'web.reports.rcm_register',
    category: 'gst',
    route: '/reports/rcm-register',
    allOf: ['reports.view', 'purchase.view'],
    related: ['web.reports.itc_register', 'web.reports.gst_payment_register', 'web.gst.gstr3b'],
    en: {
      title: 'Reverse charge register',
      description: 'Bills where you pay the GST to the government yourself, and the credit you may take for it.',
      synonyms: ['rcm register', 'reverse charge report', 'rcm report', 'rcm tax', 'reverse charge mechanism', 'gst on transport', 'gta rcm'],
      guide: {
        steps: ['Open Reports, then Reverse charge register.', 'Pick the period, such as one month.', 'Read the tax on each bill and the credit you may take.', 'Click a number to open the bill.'],
        tips: ['The totals match table 3.1(d) of GSTR-3B for the same month.', 'Tick reverse charge on a purchase or expense line to bring it here.'],
      },
    },
    hi: {
      title: 'रिवर्स चार्ज रजिस्टर',
      description: 'वे बिल जिन पर GST आप खुद सरकार को देते हैं, और उसका मिलने वाला क्रेडिट।',
      synonyms: ['रिवर्स चार्ज', 'rcm register', 'rcm report', 'खुद दिया GST'],
      guide: {
        steps: ['“रिपोर्ट” खोलें, फिर “रिवर्स चार्ज रजिस्टर”।', 'अवधि चुनें, जैसे एक महीना।', 'हर बिल का टैक्स और मिल सकने वाला क्रेडिट देखें।', 'बिल खोलने के लिए नंबर दबाएँ।'],
        tips: ['कुल राशि उसी महीने के GSTR-3B की तालिका 3.1(d) से मिलती है।', 'यहाँ लाने के लिए खरीद या खर्च की लाइन पर रिवर्स चार्ज चुनें।'],
      },
    },
  }),
  report('itc_register', {
    id: 'web.reports.itc_register',
    category: 'gst',
    route: '/reports/itc-register',
    allOf: ['reports.view', 'purchase.view'],
    related: ['web.reports.rcm_register', 'web.gst.gstr3b'],
    en: {
      title: 'Input tax credit register',
      description: 'GST on every purchase and expense: credit taken, credit not allowed, and credit given back.',
      synonyms: ['itc register', 'input credit report', 'input tax credit', 'gst credit register', 'blocked credit', 'ineligible itc', 'itc reversal', 'purchase gst report'],
      guide: {
        steps: ['Open Reports, then Input tax credit register.', 'Pick the period.', 'Read Credit taken, Not allowed and Given back for each bill.', 'Use the Credit filter to see only one kind.', 'Click a number to open the bill.'],
        tips: ['What you may claim in a month also depends on GSTR-2B. Check it in GST.', 'Use Export for Excel or PDF.'],
      },
    },
    hi: {
      title: 'इनपुट टैक्स क्रेडिट रजिस्टर',
      description: 'हर खरीद और खर्च का GST: लिया गया, अमान्य और लौटाया गया क्रेडिट।',
      synonyms: ['इनपुट क्रेडिट', 'itc register', 'आईटीसी रिपोर्ट', 'GST क्रेडिट'],
      guide: {
        steps: ['“रिपोर्ट” खोलें, फिर “इनपुट टैक्स क्रेडिट रजिस्टर”।', 'अवधि चुनें।', 'हर बिल का लिया गया, अमान्य और लौटाया गया क्रेडिट देखें।', 'सिर्फ़ एक तरह देखने के लिए “क्रेडिट” फ़िल्टर लगाएँ।', 'बिल खोलने के लिए नंबर दबाएँ।'],
        tips: ['किसी महीने में कितना क्लेम कर सकते हैं यह GSTR-2B पर भी निर्भर है। उसे GST में जाँचें।', 'Excel या PDF के लिए “एक्सपोर्ट” दबाएँ।'],
      },
    },
  }),
  report('gst_payment_register', {
    id: 'web.reports.gst_payment_register',
    category: 'gst',
    route: '/reports/gst-payment-register',
    allOf: ['reports.view', 'accounting.view'],
    related: ['web.reports.rcm_register', 'web.gst.gstr3b'],
    en: {
      title: 'GST payment register',
      description: 'GST worked out each month, how much credit covered, what you paid and what is still to pay.',
      synonyms: ['gst paid report', 'gst challan register', 'gst payments', 'gst liability register', 'gst cash ledger', 'pmt-06', 'gst paid and payable', 'gst set-off register'],
      guide: {
        steps: ['Open Reports, then GST payment register.', 'Pick the period.', 'Each month’s set-off shows the credit used and the tax to pay in cash.', 'Each payment shows its challan number and lowers what is still to pay.', 'Click a number to open the entry.'],
        tips: ['Make the set-off and the payment from GSTR-3B.', 'Entries wait in draft until someone posts them, and only posted ones show here.'],
      },
    },
    hi: {
      title: 'GST भुगतान रजिस्टर',
      description: 'हर महीने का GST, क्रेडिट से कितना चुका, कितना भुगतान किया और कितना बाकी है।',
      synonyms: ['GST भुगतान', 'gst challan', 'gst paid', 'GST चालान रजिस्टर'],
      guide: {
        steps: ['“रिपोर्ट” खोलें, फिर “GST भुगतान रजिस्टर”।', 'अवधि चुनें।', 'हर महीने का सेट-ऑफ बताता है कि कितना क्रेडिट लगा और कितना नकद देना है।', 'हर भुगतान चालान नंबर के साथ दिखता है और बाकी राशि घटाता है।', 'एंट्री खोलने के लिए नंबर दबाएँ।'],
        tips: ['सेट-ऑफ और भुगतान GSTR-3B से बनाएँ।', 'एंट्री पोस्ट होने तक ड्राफ्ट रहती है, और यहाँ सिर्फ़ पोस्ट हुई एंट्री दिखती हैं।'],
      },
    },
  }),
];
