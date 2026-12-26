import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const marketYardEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.market_yard.lots',
    category: 'sales',
    route: '/market-yard/lots',
    allOf: ['sales.view'],
    featureGate: 'market_yard',
    related: ['web.market_yard.to_bill', 'web.market_yard.charges'],
    en: {
      title: 'Market yard goods in',
      description: 'Goods sellers bring to the yard, and the auction sales to buyers.',
      synonyms: ['APMC', 'mandi', 'market commission agent', 'arhatiya', 'adat', 'market yard', 'auction', 'farmer goods', 'lot', 'vakkal'],
      guide: {
        steps: [
          'Turn on Market yard trading under Settings, Features.',
          'Set up your commission, market fee and labour under Charges.',
          'Open Sales, then Market yard, and choose Record goods in.',
          'Open the lot and choose Record sale for each buyer.',
          'Make the bills under Bills to make.',
        ],
        tips: ['The goods stay the seller’s: they never enter your own stock or sales.'],
      },
    },
    hi: {
      title: 'मंडी में आया माल',
      description: 'विक्रेता जो माल मंडी में लाते हैं और खरीदारों को नीलामी की बिक्री।',
      synonyms: ['मंडी', 'APMC', 'आढ़तिया', 'आढ़त', 'मंडी का एजेंट', 'नीलामी', 'किसान का माल', 'लॉट'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “मंडी (APMC) का काम” चालू करें।',
          '“शुल्क” में अपना कमीशन, मंडी शुल्क और मज़दूरी डालें।',
          '“बिक्री” में “मंडी” खोलें और “आया माल दर्ज करें” चुनें।',
          'लॉट खोलें और हर खरीदार के लिए “बिक्री दर्ज करें” चुनें।',
          '“बनाने वाले बिल” में बिल बनाएँ।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.market_yard.to_bill',
    category: 'sales',
    route: '/market-yard/to-bill',
    allOf: ['sales.view'],
    featureGate: 'market_yard',
    related: ['web.market_yard.lots', 'web.market_yard.bills'],
    en: {
      title: 'Market yard bills to make',
      description: 'Buyers and sellers with sales that are not billed yet, and their account balance.',
      synonyms: ['kacha bill', 'pakka bill', 'farmer settlement', 'buyer dues', 'seller dues', 'make market bill'],
      guide: {
        steps: [
          'Open Sales, then Market yard, then Bills to make.',
          'Choose Buyers or Sellers.',
          'Choose Make bill, check the sales and charges, and save.',
        ],
      },
    },
    hi: {
      title: 'मंडी के बनाने वाले बिल',
      description: 'जिन खरीदारों और विक्रेताओं की बिक्री का बिल अभी नहीं बना, और उनके खाते का शेष।',
      synonyms: ['कच्चा बिल', 'पक्का बिल', 'किसान का हिसाब', 'खरीदार का बाकी'],
      guide: {
        steps: [
          '“बिक्री”, “मंडी”, “बनाने वाले बिल” खोलें।',
          '“खरीदार” या “विक्रेता” चुनें।',
          '“बिल बनाएँ” चुनें, बिक्री और शुल्क जाँचें और सेव करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.market_yard.bills',
    category: 'sales',
    route: '/market-yard/bills',
    allOf: ['sales.view'],
    featureGate: 'market_yard',
    related: ['web.market_yard.to_bill'],
    en: {
      title: 'Market yard bills',
      description: 'Bills to buyers and sale statements for sellers, to print or cancel.',
      synonyms: ['sale patti', 'patti', 'account sale', 'market yard invoice', 'print mandi bill'],
      guide: {
        steps: [
          'Open Sales, then Market yard, then Bills.',
          'Choose a bill to read or print it.',
          'Record the money under Banking, Receipts or Payments.',
        ],
      },
    },
    hi: {
      title: 'मंडी के बिल',
      description: 'खरीदारों के बिल और विक्रेताओं के बिक्री विवरण, प्रिंट या रद्द करने के लिए।',
      synonyms: ['पट्टी', 'बिक्री पट्टी', 'मंडी का बिल प्रिंट'],
      guide: {
        steps: [
          '“बिक्री”, “मंडी”, “बिल” खोलें।',
          'पढ़ने या प्रिंट करने के लिए बिल चुनें।',
          'पैसा “बैंकिंग” में “प्राप्तियां” या “भुगतान” में दर्ज करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.market_yard.register',
    category: 'reports',
    route: '/market-yard/register',
    allOf: ['sales.view'],
    featureGate: 'market_yard',
    related: ['web.market_yard.lots'],
    en: {
      title: 'Market yard register',
      description: 'Every auction sale of a period, with the commission, market fee and labour charged.',
      synonyms: ['APMC register', 'market fee report', 'market cess', 'yard commission report', 'yard report'],
      guide: {
        steps: [
          'Open Sales, then Market yard, then Register.',
          'Pick the dates.',
          'See at the bottom how much market fee or labour is to be paid over.',
        ],
      },
    },
    hi: {
      title: 'मंडी का रजिस्टर',
      description: 'किसी अवधि की हर नीलामी बिक्री, कमीशन, मंडी शुल्क और मज़दूरी के साथ।',
      synonyms: ['मंडी रजिस्टर', 'मंडी शुल्क रिपोर्ट', 'मंडी कमीशन रिपोर्ट'],
      guide: {
        steps: [
          '“बिक्री”, “मंडी”, “रजिस्टर” खोलें।',
          'तारीखें चुनें।',
          'नीचे देखें कि कितना मंडी शुल्क या मज़दूरी आगे चुकानी है।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.market_yard.charges',
    category: 'sales',
    route: '/market-yard/charges',
    allOf: ['sales.view'],
    featureGate: 'market_yard',
    related: ['web.market_yard.lots'],
    en: {
      title: 'Market yard charges',
      description: 'Your commission, the market fee, labour and other charges, with the rates your yard uses.',
      synonyms: ['commission rate', 'market fee rate', 'hamali', 'tolai', 'labour charge', 'cess'],
      guide: {
        steps: [
          'Open Sales, then Market yard, then Charges.',
          'Choose Add charge.',
          'Pick whose bill it goes on, how it is worked out, and whose money it is.',
        ],
      },
    },
    hi: {
      title: 'मंडी के शुल्क',
      description: 'आपका कमीशन, मंडी शुल्क, मज़दूरी और दूसरे शुल्क, आपकी मंडी की दरों के साथ।',
      synonyms: ['कमीशन दर', 'मंडी शुल्क', 'हमाली', 'तुलाई', 'मज़दूरी'],
      guide: {
        steps: [
          '“बिक्री”, “मंडी”, “शुल्क” खोलें।',
          '“शुल्क जोड़ें” चुनें।',
          'चुनें कि किसके बिल पर, कैसे लगता है और पैसा किसका है।',
        ],
      },
    },
  }),
];
