import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const multicurrencyEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.multicurrency.documents',
    category: 'accounting',
    route: '/multicurrency/documents',
    allOf: ['multicurrency.view'],
    featureGate: 'multi_currency',
    related: ['web.multicurrency.outstanding', 'web.multicurrency.rates'],
    en: {
      title: 'Foreign invoices and bills',
      description: 'Bill a customer abroad in dollars or another currency, enter a foreign bill, and record what was paid.',
      synonyms: ['export invoice', 'dollar invoice', 'overseas customer', 'import bill', 'multi currency', 'foreign payment received'],
      guide: {
        steps: [
          'Turn on Foreign currency under Settings, Features.',
          'Mark the customer or supplier as Foreign Country under their state.',
          'Open Accounting, then Foreign currency.',
          'Choose New invoice or New bill and fill in the rate and items.',
          'Open it later to record the money, and the exchange gain or loss is worked out.',
        ],
      },
    },
    hi: {
      title: 'विदेशी इनवॉइस और बिल',
      description: 'विदेश के ग्राहक को डॉलर या दूसरी मुद्रा में बिल भेजें, विदेशी बिल दर्ज करें और भुगतान लिखें।',
      synonyms: ['निर्यात इनवॉइस', 'डॉलर बिल', 'विदेशी ग्राहक'],
      guide: {
        steps: [
          'Settings, Features में Foreign currency चालू करें।',
          'ग्राहक या सप्लायर का राज्य Foreign Country चुनें।',
          'Accounting में Foreign currency खोलें।',
          'New invoice या New bill चुनकर दर और आइटम भरें।',
          'पैसा आने पर उसे खोलकर दर्ज करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.multicurrency.outstanding',
    category: 'accounting',
    route: '/multicurrency/outstanding',
    allOf: ['multicurrency.view'],
    featureGate: 'multi_currency',
    related: ['web.multicurrency.gains'],
    en: {
      title: 'Unpaid foreign amounts',
      description: 'What is still to be received or paid in each currency, what it is worth now, and period-end values.',
      synonyms: ['forex exposure', 'foreign debtors', 'revaluation', 'unrealised gain', 'year end exchange rate'],
      guide: {
        steps: [
          'Open Accounting, then Foreign currency.',
          'Choose Unpaid today and set the date.',
          'At a period end, choose Write the value to put the difference in the books.',
        ],
      },
    },
    hi: {
      title: 'बाकी विदेशी रकम',
      description: 'हर मुद्रा में क्या मिलना या देना बाकी है, आज उसका मूल्य, और अवधि के अंत का मूल्य।',
      synonyms: ['विदेशी बकाया', 'विदेशी मुद्रा पुनर्मूल्यांकन'],
      guide: {
        steps: [
          'Accounting में Foreign currency खोलें।',
          'Unpaid today चुनकर तारीख लगाएँ।',
          'अवधि के अंत में Write the value चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.multicurrency.gains',
    category: 'accounting',
    route: '/multicurrency/gains',
    allOf: ['multicurrency.view', 'multicurrency.export'],
    featureGate: 'multi_currency',
    related: ['web.multicurrency.outstanding'],
    en: {
      title: 'Exchange gains and losses',
      description: 'What changes in the exchange rate gained or cost you on foreign payments, by currency.',
      synonyms: ['forex gain', 'currency loss', 'exchange difference report'],
      guide: {
        steps: [
          'Open Accounting, then Foreign currency.',
          'Choose Gains and losses.',
          'Set the dates.',
        ],
      },
    },
    hi: {
      title: 'विनिमय लाभ और हानि',
      description: 'विदेशी भुगतानों पर दर बदलने से हुआ लाभ या हानि, मुद्रा के अनुसार।',
      synonyms: ['विदेशी मुद्रा लाभ', 'विनिमय अंतर'],
      guide: {
        steps: [
          'Accounting में Foreign currency खोलें।',
          'Gains and losses चुनें।',
          'तारीखें चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.multicurrency.exports',
    category: 'accounting',
    route: '/multicurrency/exports',
    allOf: ['multicurrency.view', 'multicurrency.export'],
    featureGate: 'multi_currency',
    related: ['web.multicurrency.documents'],
    en: {
      title: 'Export register',
      description: 'Every export invoice with its shipping bill, port, letter of undertaking and IGST, for your GST return.',
      synonyms: ['shipping bill list', 'export refund', 'port code report'],
      guide: {
        steps: [
          'Open Accounting, then Foreign currency.',
          'Choose Export register.',
          'Set the dates. Open an invoice to add its shipping papers.',
        ],
      },
    },
    hi: {
      title: 'निर्यात रजिस्टर',
      description: 'हर निर्यात इनवॉइस, उसका शिपिंग बिल, पोर्ट, लेटर और IGST, GST रिटर्न के लिए।',
      synonyms: ['शिपिंग बिल सूची', 'निर्यात रिफ़ंड'],
      guide: {
        steps: [
          'Accounting में Foreign currency खोलें।',
          'Export register चुनें।',
          'तारीखें चुनें। शिपिंग कागज़ जोड़ने के लिए इनवॉइस खोलें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.multicurrency.rates',
    category: 'accounting',
    route: '/multicurrency/rates',
    allOf: ['multicurrency.view'],
    featureGate: 'multi_currency',
    related: ['web.multicurrency.documents'],
    en: {
      title: 'Exchange rates and letters of undertaking',
      description: 'Save the rupee rate of each currency by date, and the letter that lets you export without GST.',
      synonyms: ['dollar rate', 'currency master', 'lut number', 'rupee rate', 'export without gst'],
      guide: {
        steps: [
          'Open Accounting, then Foreign currency.',
          'Choose Rates and letters.',
          'Choose Add a rate, or Add a letter, and save.',
        ],
      },
    },
    hi: {
      title: 'विनिमय दरें और लेटर ऑफ़ अंडरटेकिंग',
      description: 'हर मुद्रा की तारीख के साथ रुपये की दर, और बिना GST निर्यात का लेटर सहेजें।',
      synonyms: ['डॉलर की दर', 'एलयूटी नंबर'],
      guide: {
        steps: [
          'Accounting में Foreign currency खोलें।',
          'Rates and letters चुनें।',
          'Add a rate या Add a letter चुनकर सहेजें।',
        ],
      },
    },
  }),
];
