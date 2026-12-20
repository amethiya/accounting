import { plannedReportEntry, webEntry } from './define.js';
import { reportsBooksEntries } from './reports-books.js';
import { outstandingFollowUpEntries, reportsOutstandingEntries } from './reports-outstanding.js';
import { reportsRegistersEntries } from './reports-registers.js';
import { reportsStockEntries } from './reports-stock.js';
import { PROFIT_VIEW_KEYS } from '../../../reports/access.js';
import type { FeatureEntry } from '../../types.js';

const RV = ['reports.view'];

interface Row {
  key: string;
  interim?: string;
  related?: string[];
  enTitle: string;
  enDesc: string;
  enSyn: string[];
  enNote: string;
  hiTitle: string;
  hiDesc: string;
  hiSyn: string[];
  hiNote: string;
}

const ROWS: Row[] = [];

export const reportsEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.reports.centre',
    category: 'reports',
    route: '/reports',
    allOf: RV,
    related: ['web.accounting.trialBalance', 'web.accounting.dayBook', 'web.accounting.ledgers', 'web.inventory.stock'],
    en: {
      title: 'Reports',
      description: 'The reports centre: every report you may open, grouped, searchable, with your favourites on top.',
      synonyms: ['reports', 'all reports', 'MIS', 'report centre', 'reports centre', 'business reports', 'favourite reports'],
      guide: {
        steps: [
          'Open Reports from the left menu.',
          'Type in the search box to find a report by name, for example trial balance.',
          'Click the star on a card to keep that report under Favourites at the top.',
          'Click a card to open the report, then set the period or filters.',
          'Use Export to download Excel or PDF after you confirm, or Print to open the PDF for printing.',
        ],
        tips: ['Press / to jump to search, F on a focused card to star it, and the arrow keys to move between cards.', 'You only see reports your role may open.'],
      },
    },
    hi: {
      title: 'रिपोर्ट',
      description: 'रिपोर्ट केंद्र: आप जो भी रिपोर्ट खोल सकते हैं, समूह में, खोज के साथ और पसंदीदा सबसे ऊपर।',
      synonyms: ['रिपोर्ट', 'सभी रिपोर्ट', 'MIS', 'reports list', 'पसंदीदा रिपोर्ट'],
      guide: {
        steps: [
          'बाएँ मेन्यू से Reports खोलें।',
          'खोज बॉक्स में रिपोर्ट का नाम लिखें, जैसे ट्रायल बैलेंस।',
          'किसी कार्ड का स्टार दबाएँ ताकि वह रिपोर्ट सबसे ऊपर पसंदीदा में रहे।',
          'रिपोर्ट खोलने के लिए कार्ड दबाएँ, फिर अवधि या फ़िल्टर चुनें।',
          'पुष्टि के बाद Excel या PDF डाउनलोड के लिए Export, या छापने के लिए Print दबाएँ।',
        ],
        tips: ['खोज पर जाने के लिए /, कार्ड पर स्टार के लिए F और कार्ड बदलने के लिए तीर कुंजियाँ दबाएँ।', 'आपको केवल वही रिपोर्ट दिखती हैं जो आपकी भूमिका खोल सकती है।'],
      },
    },
  }),
  ...reportsBooksEntries,
  ...reportsRegistersEntries,
  ...reportsOutstandingEntries,
  ...outstandingFollowUpEntries,
  ...reportsStockEntries,
  {
    ...webEntry({
      id: 'web.reports.party_statement',
      category: 'reports',
      route: '/reports/party-statement',
      allOf: [...PROFIT_VIEW_KEYS],
      related: ['web.reports.receivables', 'web.reports.payables', 'web.accounting.ledgers', 'web.sales.customers'],
      en: {
        title: 'Party statement',
        description: 'A customer or supplier account statement with a running balance and the bills still open, ready to print or download.',
        synonyms: ['party statement', 'customer statement', 'account statement for party', 'supplier statement', 'statement to send to customer', 'customer ledger', 'party hisab'],
        guide: {
          steps: [
            'Open Reports, then Party statement. You can also use Statement on a party row in Outstanding or on a party in Masters.',
            'Pick the customer or supplier, then set the period.',
            'Read the opening balance, each entry with its running balance, and the closing balance.',
            'Click a voucher or document number to open it.',
            'Below the entries, check the open items as at the end date. Turn them off if you only want the ledger.',
            'Use Export for Excel or PDF after you confirm, or Print to open the PDF for printing.',
          ],
          tips: ['A party that is both customer and supplier shows two open-items blocks.', 'On account is money not matched to any bill.'],
        },
      },
      hi: {
        title: 'पार्टी स्टेटमेंट',
        description: 'ग्राहक या सप्लायर का खाता विवरण, चालू शेष और खुले बिल के साथ, प्रिंट या डाउनलोड के लिए तैयार।',
        synonyms: ['पार्टी स्टेटमेंट', 'party statement', 'ग्राहक का हिसाब', 'party hisab', 'खाता विवरण', 'ग्राहक खाता', 'सप्लायर स्टेटमेंट'],
        guide: {
          steps: [
            'Reports खोलें, फिर Party statement। Outstanding की पार्टी पंक्ति या Masters की पार्टी पर Statement भी दबा सकते हैं।',
            'ग्राहक या सप्लायर चुनें, फिर अवधि तय करें।',
            'शुरुआती शेष, हर प्रविष्टि का चालू शेष और अंतिम शेष देखें।',
            'वाउचर या दस्तावेज़ का नंबर दबाकर उसे खोलें।',
            'प्रविष्टियों के नीचे अंतिम तारीख तक खुले बिल देखें। केवल लेजर चाहिए तो उन्हें बंद करें।',
            'पुष्टि के बाद Excel या PDF के लिए Export, या छापने के लिए Print दबाएँ।',
          ],
          tips: ['जो पार्टी ग्राहक और सप्लायर दोनों है उसके दो खुले-बिल खंड दिखते हैं।', 'खाते में वह रकम है जो किसी बिल से नहीं मिली।'],
        },
      },
    }),
    kind: 'report' as const,
    reportKey: 'party_statement',
  },
  ...ROWS.map((r) =>
    plannedReportEntry({
      id: `web.reports.${r.key}`,
      category: 'reports',
      reportKey: r.key,
      allOf: RV,
      ...(r.interim ? { interimFeatureId: r.interim } : {}),
      ...(r.related ? { related: r.related } : {}),
      en: { title: r.enTitle, description: r.enDesc, synonyms: r.enSyn, plannedNote: r.enNote },
      hi: { title: r.hiTitle, description: r.hiDesc, synonyms: r.hiSyn, plannedNote: r.hiNote },
    }),
  ),
];
