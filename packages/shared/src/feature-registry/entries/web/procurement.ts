import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const procurementEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.procurement.requests',
    category: 'purchases',
    route: '/procurement/requests',
    allOf: ['procurement.view'],
    featureGate: 'procurement',
    related: ['web.procurement.receive'],
    en: {
      title: 'Requests to buy',
      description: 'Staff ask for items, someone approves, and the request becomes a purchase order.',
      synonyms: ['purchase requisition', 'indent', 'material request', 'ask for items'],
      guide: {
        steps: [
          'Turn on Procurement under Settings, Features.',
          'Open Purchases, then Procurement.',
          'Choose Ask for items and list what you need.',
          'Choose Send for approval.',
          'Once approved, choose Make a purchase order.',
        ],
      },
    },
    hi: {
      title: 'खरीद की मांग',
      description: 'स्टाफ आइटम माँगता है, कोई मंज़ूर करता है, और मांग खरीद ऑर्डर बनती है।',
      synonyms: ['इंडेंट', 'सामान की मांग'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “खरीद प्रबंधन” चालू करें।',
          '“खरीद” में “खरीद प्रबंधन” खोलें।',
          '“आइटम माँगें” चुनकर ज़रूरत लिखें।',
          '“मंज़ूरी के लिए भेजें” चुनें।',
          'मंज़ूरी के बाद “खरीद ऑर्डर बनाएँ” चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.procurement.receive',
    category: 'purchases',
    route: '/procurement/receive',
    allOf: ['procurement.view'],
    featureGate: 'procurement',
    related: ['web.procurement.receipts', 'web.procurement.bills'],
    en: {
      title: 'Goods to receive',
      description: 'Purchase orders still waiting for goods, how late they are, and receiving them.',
      synonyms: ['grn entry', 'pending purchase orders', 'goods inward', 'late deliveries'],
      guide: {
        steps: [
          'Open Purchases, then Procurement.',
          'Choose To receive and open the order.',
          'Enter what came and what you sent back.',
          'Choose Receive.',
          'Choose Make the bill when the bill arrives.',
        ],
      },
    },
    hi: {
      title: 'आने वाला माल',
      description: 'खरीद ऑर्डर जिनका माल बाकी है, कितनी देर हुई, और माल लेना।',
      synonyms: ['माल आवक', 'बाकी खरीद ऑर्डर'],
      guide: {
        steps: [
          '“खरीद” में “खरीद प्रबंधन” खोलें।',
          '“आने वाला माल” चुनकर ऑर्डर खोलें।',
          'क्या आया और क्या वापस भेजा, लिखें।',
          '“माल लें” चुनें।',
          'बिल आने पर “बिल बनाएँ” चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.procurement.receipts',
    category: 'purchases',
    route: '/procurement/receipts',
    allOf: ['procurement.view'],
    featureGate: 'procurement',
    related: ['web.procurement.receive'],
    en: {
      title: 'Goods received',
      description: 'Every delivery taken in, with what was accepted and what was sent back.',
      synonyms: ['grn register', 'goods receipt note', 'inward register', 'delivery record'],
      guide: {
        steps: [
          'Open Purchases, then Procurement.',
          'Choose Goods received.',
          'Open a delivery to see its items or undo it.',
        ],
      },
    },
    hi: {
      title: 'मिला माल',
      description: 'हर ली गई डिलीवरी, क्या स्वीकार हुआ और क्या वापस गया।',
      synonyms: ['जीआरएन', 'आवक रजिस्टर'],
      guide: {
        steps: [
          '“खरीद” में “खरीद प्रबंधन” खोलें।',
          '“मिला माल” चुनें।',
          'आइटम देखने या वापस लेने के लिए डिलीवरी खोलें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.procurement.bills',
    category: 'purchases',
    route: '/procurement/bills',
    allOf: ['procurement.view', 'purchase.view'],
    featureGate: 'procurement',
    related: ['web.procurement.receive'],
    en: {
      title: 'Bill check',
      description: 'Compares each supplier bill with its order and the goods received.',
      synonyms: ['three way match', '3 way matching', 'bill mismatch', 'price variance'],
      guide: {
        steps: [
          'Open Purchases, then Procurement.',
          'Choose Bill check to see bills that differ.',
          'Correct the bill, or choose Accept the difference.',
        ],
      },
    },
    hi: {
      title: 'बिल जाँच',
      description: 'हर सप्लायर बिल को ऑर्डर और मिले माल से मिलाता है।',
      synonyms: ['बिल मिलान', 'कीमत का अंतर'],
      guide: {
        steps: [
          '“खरीद” में “खरीद प्रबंधन” खोलें।',
          '“बिल जाँच” चुनकर अलग बिल देखें।',
          'बिल ठीक करें या “अंतर स्वीकार करें” चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.procurement.suppliers',
    category: 'purchases',
    route: '/procurement/suppliers',
    allOf: ['procurement.view'],
    featureGate: 'procurement',
    related: ['web.procurement.receipts'],
    en: {
      title: 'Supplier performance',
      description: 'How often each supplier delivers on time and how much is sent back.',
      synonyms: ['vendor rating', 'supplier scorecard', 'on time delivery', 'vendor performance'],
      guide: {
        steps: [
          'Open Purchases, then Procurement.',
          'Choose Suppliers.',
          'Set the dates.',
        ],
      },
    },
    hi: {
      title: 'सप्लायर का काम',
      description: 'हर सप्लायर कितनी बार समय पर माल देता है और कितना वापस जाता है।',
      synonyms: ['वेंडर रेटिंग', 'समय पर डिलीवरी'],
      guide: {
        steps: [
          '“खरीद” में “खरीद प्रबंधन” खोलें।',
          '“सप्लायर” चुनें।',
          'तारीखें चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.procurement.settings',
    category: 'purchases',
    route: '/procurement/settings',
    allOf: ['procurement.view', 'procurement.approve'],
    featureGate: 'procurement',
    related: ['web.procurement.bills'],
    en: {
      title: 'Buying rules',
      description: 'When a request needs approval, and how much a bill may differ from its order.',
      synonyms: ['approval limit purchase', 'match tolerance', 'procurement settings'],
      guide: {
        steps: [
          'Open Purchases, then Procurement.',
          'Choose Rules.',
          'Set the limits and choose Save.',
        ],
      },
    },
    hi: {
      title: 'खरीद के नियम',
      description: 'मांग पर मंज़ूरी कब चाहिए, और बिल ऑर्डर से कितना अलग हो सकता है।',
      synonyms: ['मंज़ूरी की सीमा', 'खरीद सेटिंग'],
      guide: {
        steps: [
          '“खरीद” में “खरीद प्रबंधन” खोलें।',
          '“नियम” चुनें।',
          'सीमा तय करके “सहेजें” चुनें।',
        ],
      },
    },
  }),
];
