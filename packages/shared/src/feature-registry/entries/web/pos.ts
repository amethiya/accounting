import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const posEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.pos.counter',
    category: 'sales',
    route: '/pos/counter',
    allOf: ['pos.view', 'pos.create'],
    featureGate: 'pos',
    related: ['web.pos.shifts', 'web.pos.sales'],
    en: {
      title: 'Shop counter',
      description: 'Bill a customer at the counter: scan items, take cash, UPI or card, and print a receipt.',
      synonyms: ['pos', 'point of sale', 'retail billing', 'counter billing', 'barcode billing', 'quick bill'],
      guide: {
        steps: [
          'Turn on Shop billing under Settings, Features.',
          'Open Sales, then Shop billing.',
          'Type the cash in the drawer to start your shift.',
          'Scan or tap each item.',
          'Choose Take payment, then Finish sale.',
        ],
      },
    },
    hi: {
      title: 'दुकान काउंटर',
      description: 'काउंटर पर बिल बनाएँ: आइटम स्कैन करें, नकद, UPI या कार्ड लें और रसीद छापें।',
      synonyms: ['पीओएस', 'काउंटर बिल', 'फटाफट बिल'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “दुकान बिलिंग” चालू करें।',
          '“बिक्री” में “दुकान बिलिंग” खोलें।',
          'शिफ़्ट शुरू करने के लिए दराज़ का नकद लिखें।',
          'हर आइटम स्कैन करें या दबाएँ।',
          '“भुगतान लें”, फिर “बिक्री पूरी करें” चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.pos.sales',
    category: 'sales',
    route: '/pos/sales',
    allOf: ['pos.view'],
    featureGate: 'pos',
    related: ['web.pos.counter'],
    en: {
      title: 'Counter sales and returns',
      description: 'Find a counter bill, print its receipt again, take goods back or undo a mistake.',
      synonyms: ['reprint receipt', 'counter return', 'refund a customer', 'undo a sale'],
      guide: {
        steps: [
          'Open Sales, then Shop billing.',
          'Choose Sales and search the bill number.',
          'Open the bill to print it, take goods back or undo it.',
        ],
      },
    },
    hi: {
      title: 'काउंटर बिक्री और वापसी',
      description: 'काउंटर का बिल खोजें, रसीद फिर छापें, माल वापस लें या गलती सुधारें।',
      synonyms: ['रसीद दोबारा छापना', 'काउंटर वापसी'],
      guide: {
        steps: [
          '“बिक्री” में “दुकान बिलिंग” खोलें।',
          '“बिक्री” टैब में बिल नंबर खोजें।',
          'बिल खोलकर छापें, माल वापस लें या वापस लें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.pos.shifts',
    category: 'sales',
    route: '/pos/shifts',
    allOf: ['pos.view'],
    featureGate: 'pos',
    related: ['web.pos.counter', 'web.pos.report'],
    en: {
      title: 'Counter shifts and cash count',
      description: 'Count the drawer at the end of a shift, see any cash short or extra, and move cash to the bank.',
      synonyms: ['day close', 'cash count', 'drawer cash', 'cash short', 'shift close'],
      guide: {
        steps: [
          'Open Sales, then Shop billing, then Shifts.',
          'Open your shift.',
          'Choose Close shift and type the cash you counted.',
          'A manager can accept a difference to write it to the books.',
        ],
      },
    },
    hi: {
      title: 'काउंटर शिफ़्ट और नकद गिनती',
      description: 'शिफ़्ट के अंत में नकद गिनें, कम या ज़्यादा देखें और नकद बैंक में ले जाएँ।',
      synonyms: ['दिन बंद करना', 'नकद गिनना'],
      guide: {
        steps: [
          '“बिक्री” में “दुकान बिलिंग”, फिर “शिफ़्ट” खोलें।',
          'अपनी शिफ़्ट खोलें।',
          '“शिफ़्ट बंद करें” चुनकर गिना नकद लिखें।',
          'मैनेजर अंतर स्वीकार करके बहीखाते में लिख सकता है।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.pos.report',
    category: 'sales',
    route: '/pos/report',
    allOf: ['pos.view', 'pos.export'],
    featureGate: 'pos',
    related: ['web.pos.shifts'],
    en: {
      title: 'Counter sales report',
      description: 'What the shop sold in a period, how customers paid, who sold it and what sold best.',
      synonyms: ['daily sales summary', 'payment mode report', 'best sellers at the counter', 'cashier report'],
      guide: {
        steps: [
          'Open Sales, then Shop billing.',
          'Choose Report.',
          'Set the dates.',
        ],
      },
    },
    hi: {
      title: 'काउंटर बिक्री रिपोर्ट',
      description: 'किसी अवधि में दुकान ने क्या बेचा, भुगतान कैसे हुआ और क्या सबसे ज़्यादा बिका।',
      synonyms: ['दिन की बिक्री', 'भुगतान रिपोर्ट'],
      guide: {
        steps: [
          '“बिक्री” में “दुकान बिलिंग” खोलें।',
          '“रिपोर्ट” चुनें।',
          'तारीखें चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.pos.settings',
    category: 'sales',
    route: '/pos/settings',
    allOf: ['pos.view', 'pos.approve'],
    featureGate: 'pos',
    related: ['web.pos.counter'],
    en: {
      title: 'Shop billing settings',
      description: 'Choose the drawer’s cash account, where UPI and card money goes, and the most a cashier may discount.',
      synonyms: ['counter setup', 'card machine account', 'cashier discount limit'],
      guide: {
        steps: [
          'Open Sales, then Shop billing.',
          'Choose Settings.',
          'Pick the accounts and the discount limit, then choose Save.',
        ],
      },
    },
    hi: {
      title: 'दुकान बिलिंग सेटिंग',
      description: 'दराज़ का नकद खाता, UPI और कार्ड का बैंक खाता और कैशियर की छूट सीमा चुनें।',
      synonyms: ['काउंटर सेटअप', 'छूट की सीमा'],
      guide: {
        steps: [
          '“बिक्री” में “दुकान बिलिंग” खोलें।',
          '“सेटिंग” चुनें।',
          'खाते और छूट सीमा चुनकर “सहेजें” चुनें।',
        ],
      },
    },
  }),
];
