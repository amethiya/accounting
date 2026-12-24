import { webEntry } from './define.js';
import type { FeatureEntry, FeatureGuide } from '../../types.js';

const RV = ['reports.view'];

interface Lang {
  title: string;
  description: string;
  synonyms: string[];
  guide: FeatureGuide;
}

interface Row {
  key: string;
  route: string;
  allOf: string[];
  related?: string[];
  en: Lang;
  hi: Lang;
}

/**
 * T-1725: the Outstanding section (Receivables, Payables, Due dates). Each was a planned report entry before its page existed;
 * one entry per tab, so a search for "who owes me", "udhaar" or "debtors" opens exactly one.
 */
const ROWS: Row[] = [
  {
    key: 'receivables',
    route: '/outstanding/receivables',
    allOf: [...RV, 'sales.view'],
    related: ['web.reports.due_dates', 'web.reports.payables', 'web.sales.invoices', 'web.banking.receipts'],
    en: {
      title: 'Receivables',
      description: 'What customers owe you, by party or by bill, aged by days overdue as at any date.',
      synonyms: ['outstanding receivables', 'receivables', 'debtors ageing', 'who owes me', 'pending payments from customers', 'udhaar', 'receivables ageing', 'customer outstanding', 'money to collect', 'ageing report', 'send payment reminder', 'payment reminder email', 'remind customer', 'reminder history', 'dunning'],
      guide: {
        steps: [
          'Open Outstanding from the left menu, then the Receivables tab.',
          'Read the tiles: total outstanding, overdue, not yet due and on account.',
          'Change As at to age the books on another date, or switch Age by between due date and bill date.',
          'Click a party name to see its open invoices, or choose By bill for all invoices at once.',
          'Click an ageing tile in the bill view to show only that bucket.',
          'Use the row menu to record a receipt, send a payment reminder or add a follow-up. Use Export after you confirm.',
        ],
        tips: ['On account is money not matched to any bill, such as advances and opening balances. It is not aged.', 'A reminder is an email you write and send yourself. The list of open bills can be attached, and the Reminders history shows what was sent.'],
      },
    },
    hi: {
      title: 'प्राप्य (बकाया लेनदारी)',
      description: 'ग्राहकों पर आपका बकाया, पार्टी या बिल के अनुसार, किसी भी तारीख तक अतिदेय दिनों के हिसाब से।',
      synonyms: ['बकाया', 'लेनदारी', 'udhaar', 'baki kitna hai', 'ग्राहक बकाया', 'देनदार', 'किसने कितना देना है', 'वसूली', 'रिमाइंडर भेजो', 'payment reminder', 'याद दिलाना'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बकाया” खोलें, फिर “प्राप्य” टैब।',
          'टाइल देखें: कुल बकाया, अतिदेय, अभी देय नहीं और खाते में।',
          'किसी दूसरी तारीख का हिसाब देखने के लिए “तारीख तक” बदलें, या “आयु का आधार” में देय तारीख और बिल तारीख चुनें।',
          'किसी पार्टी का नाम दबाकर उसके खुले इनवॉइस देखें, या सभी इनवॉइस एक साथ देखने के लिए “बिल के अनुसार” चुनें।',
          'बिल दृश्य में किसी आयु टाइल को दबाकर सिर्फ वही वर्ग देखें।',
          'रसीद दर्ज करने, रिमाइंडर भेजने या फॉलो-अप जोड़ने के लिए पंक्ति मेन्यू का उपयोग करें। पुष्टि के बाद “एक्सपोर्ट” दबाएँ।',
        ],
        tips: ['खाते में वह रकम है जो किसी बिल से नहीं मिली, जैसे अग्रिम और प्रारंभिक शेष। इसकी आयु नहीं गिनी जाती।', 'रिमाइंडर आपका लिखा ईमेल है जिसे आप खुद भेजते हैं। खुले बिलों की सूची साथ जोड़ी जा सकती है, और रिमाइंडर इतिहास में भेजे गए दिखते हैं।'],
      },
    },
  },
  {
    key: 'payables',
    route: '/outstanding/payables',
    allOf: [...RV, 'purchase.view'],
    related: ['web.reports.due_dates', 'web.reports.receivables', 'web.purchases.bills', 'web.banking.payments'],
    en: {
      title: 'Payables',
      description: 'What you owe suppliers, by party or by bill, aged by days overdue as at any date.',
      synonyms: ['creditors ageing', 'payables', 'what I owe', 'pending bills to pay', 'payables ageing', 'supplier outstanding', 'bills due', 'money to pay', 'vendor outstanding'],
      guide: {
        steps: [
          'Open Outstanding from the left menu, then the Payables tab.',
          'Read the tiles: total payable, overdue, not yet due and on account.',
          'Change As at to see what you owed on another date.',
          'Click a supplier name to see its open bills and payable expenses.',
          'Use the row menu to record a payment against a supplier or a bill.',
          'Use Export for Excel or PDF after you confirm.',
        ],
        tips: ['Payable expenses entered on credit appear here together with purchase bills.', 'A negative balance (shown with Dr) means the supplier owes you.'],
      },
    },
    hi: {
      title: 'देय (बकाया देनदारी)',
      description: 'सप्लायरों को आपका बकाया, पार्टी या बिल के अनुसार, किसी भी तारीख तक अतिदेय दिनों के हिसाब से।',
      synonyms: ['देनदारी', 'कितना देना है', 'supplier ko dena', 'payables', 'लेनदार', 'सप्लायर बकाया', 'बिल चुकाने हैं'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बकाया” खोलें, फिर “देय” टैब।',
          'टाइल देखें: कुल देय, अतिदेय, अभी देय नहीं और खाते में।',
          'किसी दूसरी तारीख पर आप पर कितना बकाया था यह देखने के लिए “तारीख तक” बदलें।',
          'किसी सप्लायर का नाम दबाकर उसके खुले बिल और उधार खर्च देखें।',
          'किसी सप्लायर या बिल के विरुद्ध भुगतान दर्ज करने के लिए पंक्ति मेन्यू का उपयोग करें।',
          'पुष्टि के बाद Excel या PDF के लिए “एक्सपोर्ट” दबाएँ।',
        ],
        tips: ['उधार दर्ज किए खर्च खरीद बिलों के साथ यहीं दिखते हैं।', 'ऋणात्मक शेष (नावे के साथ) का मतलब सप्लायर पर आपका बकाया है।'],
      },
    },
  },
  {
    key: 'due_dates',
    route: '/outstanding/due-dates',
    allOf: RV,
    related: ['web.reports.receivables', 'web.reports.payables'],
    en: {
      title: 'Due dates',
      description: 'Invoices and bills coming due or already overdue, listed day by day with day totals.',
      synonyms: ['due dates', 'due list', 'payment due report', 'overdue invoices', 'upcoming dues', 'what is due this week', 'payments due', 'collections this week', 'bills due this week'],
      guide: {
        steps: [
          'Open Outstanding from the left menu, then the Due dates tab.',
          'Choose Receivable or Payable.',
          'Pick the window: This week, Next 7 days, This month, or Custom up to 92 days.',
          'Read the Overdue block first, then each day with its total.',
          'Turn off Include overdue to see only what falls due inside the window.',
          'Use the row menu to record the money, or Export after you confirm.',
        ],
        tips: ['An item with no due date is listed on its bill date.', 'Totals are as at today.'],
      },
    },
    hi: {
      title: 'देय तारीखें',
      description: 'जो इनवॉइस और बिल देय होने वाले हैं या अतिदेय हैं, दिन-दर-दिन और दिन के कुल के साथ।',
      synonyms: ['देय तारीखें', 'due date list', 'kab paisa aayega', 'overdue list', 'इस हफ्ते क्या देय है', 'आने वाली वसूली'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बकाया” खोलें, फिर “देय तिथियाँ” टैब।',
          '“प्राप्य” या “देय” चुनें।',
          'अवधि चुनें: “इस सप्ताह”, “अगले 7 दिन”, “यह महीना”, या “अपनी पसंद” (अधिकतम 92 दिन)।',
          'पहले “समय बीत गया” वाला हिस्सा देखें, फिर हर दिन उसके कुल के साथ।',
          'सिर्फ अवधि के भीतर वाले देखने के लिए “अतिदेय शामिल करें” बंद करें।',
          'रकम दर्ज करने के लिए पंक्ति मेन्यू का उपयोग करें, या पुष्टि के बाद “एक्सपोर्ट” दबाएँ।',
        ],
        tips: ['जिस प्रविष्टि की देय तारीख नहीं है वह बिल की तारीख पर दिखती है।', 'कुल आज की स्थिति के अनुसार हैं।'],
      },
    },
  },
];

export const reportsOutstandingEntries: FeatureEntry[] = ROWS.map((r) => ({
  ...webEntry({
    id: `web.reports.${r.key}`,
    category: 'reports',
    route: r.route,
    allOf: r.allOf,
    ...(r.related ? { related: r.related } : {}),
    en: r.en,
    hi: r.hi,
  }),
  kind: 'report' as const,
  reportKey: r.key,
}));

/** T-1727: the Follow-ups tab. Not a report, so it is a plain screen entry; reminders live on the Receivables screen (one entry each). */
export const outstandingFollowUpEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.outstanding.follow_ups',
    category: 'reports',
    route: '/outstanding/follow-ups',
    allOf: RV,
    anyOf: ['sales.view', 'purchase.view'],
    related: ['web.reports.receivables', 'web.reports.payables', 'web.reports.due_dates'],
    en: {
      title: 'Follow-ups',
      description: 'In-app to-dos for chasing payments: who to call, by when, and who is doing it.',
      synonyms: ['payment follow up', 'follow ups', 'collection tasks', 'call customer reminder', 'chase payment', 'payment tasks'],
      guide: {
        steps: [
          'Open Outstanding from the left menu, then the Follow-ups tab.',
          'Choose Mine or Everyone, then Open, Done or Cancelled.',
          'For open ones, narrow by Overdue, By today or Next 7 days.',
          'Mark a follow-up Done when you have chased it, or Edit its date, note or owner.',
          'To add one, use the row menu of a party in Receivables or Payables and choose Add follow-up.',
        ],
        tips: ['The number beside Outstanding in the menu counts follow-ups that are overdue or due today.', 'If a colleague changed a follow-up first, reload the list and try again.'],
      },
    },
    hi: {
      title: 'फॉलो-अप',
      description: 'भुगतान वसूली के ऐप के भीतर के काम: किसे फोन करना है, कब तक और कौन कर रहा है।',
      synonyms: ['भुगतान फॉलो अप', 'वसूली के काम', 'ग्राहक को फोन', 'payment follow up', 'follow up', 'पैसे माँगने का काम'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बकाया” खोलें, फिर “फॉलो-अप” टैब।',
          '“मेरे” या “सभी के” चुनें, फिर “खुला”, “पूरा” या “रद्द”।',
          'खुले वालों को “समय बीत गया”, “आज तक” या “अगले 7 दिन” से छाँटें।',
          'वसूली के बाद फॉलो-अप को “पूरा” चुनें, या उसकी तारीख, टिप्पणी या ज़िम्मेदार बदलें।',
          'नया जोड़ने के लिए “प्राप्य” या “देय” में पार्टी का पंक्ति मेन्यू खोलकर “फॉलो-अप जोड़ें” चुनें।',
        ],
        tips: ['मेन्यू में “बकाया” के पास की संख्या अतिदेय या आज देय फॉलो-अप गिनती है।', 'अगर किसी साथी ने पहले बदल दिया हो तो सूची दोबारा लोड करके फिर कोशिश करें।'],
      },
    },
  }),
];
