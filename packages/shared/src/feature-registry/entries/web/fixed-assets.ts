import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const fixedAssetsEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.assets.register',
    category: 'accounting',
    route: '/fixed-assets/register',
    allOf: ['fixedassets.view'],
    featureGate: 'fixed_assets',
    related: ['web.assets.depreciation', 'web.assets.categories'],
    en: {
      title: 'Fixed assets',
      description: 'Things the business owns and uses for years, with cost, depreciation so far and value today.',
      synonyms: ['asset register', 'plant and machinery list', 'company vehicles', 'sell an asset', 'scrap an asset', 'asset disposal'],
      guide: {
        steps: [
          'Turn on Fixed assets under Settings, Features.',
          'Open Accounting, then Fixed assets.',
          'Choose Add asset and enter its name, category, cost and dates.',
          'Open an asset to see its depreciation or to sell or scrap it.',
        ],
        tips: ['Record the purchase itself as a bill or journal.'],
      },
    },
    hi: {
      title: 'स्थायी संपत्तियाँ',
      description: 'व्यवसाय की सालों चलने वाली चीज़ें, उनकी लागत, अब तक का मूल्यह्रास और आज का मूल्य।',
      synonyms: ['एसेट रजिस्टर', 'संपत्ति बेचना', 'मशीनरी की सूची'],
      guide: {
        steps: [
          '“सेटिंग” में “सुविधाएँ” से “स्थायी संपत्तियाँ” चालू करें।',
          '“लेखा” में “स्थायी संपत्तियाँ” खोलें।',
          '“संपत्ति जोड़ें” चुनें और नाम, श्रेणी, लागत और तारीख भरें।',
          'संपत्ति खोलकर मूल्यह्रास देखें या उसे बेचें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.assets.depreciation',
    category: 'accounting',
    route: '/fixed-assets/depreciation',
    allOf: ['fixedassets.view'],
    featureGate: 'fixed_assets',
    related: ['web.assets.register', 'web.assets.tax'],
    en: {
      title: 'Depreciation',
      description: 'Work out and post the depreciation due on all assets up to a date.',
      synonyms: ['charge depreciation', 'slm', 'wdv', 'written down value', 'straight line method', 'post depreciation'],
      guide: {
        steps: [
          'Open Fixed assets, then Depreciation.',
          'Pick the date to charge up to.',
          'Check the amount for each asset.',
          'Choose Post depreciation to make one journal entry.',
        ],
        tips: ['The latest run can be undone if something was wrong.'],
      },
    },
    hi: {
      title: 'मूल्यह्रास',
      description: 'किसी तारीख तक सभी संपत्तियों का बाकी मूल्यह्रास निकालें और पोस्ट करें।',
      synonyms: ['डेप्रिसिएशन', 'घिसावट', 'mulya hras'],
      guide: {
        steps: [
          '“स्थायी संपत्तियाँ” में “मूल्यह्रास” खोलें।',
          'किस तारीख तक लगाना है वह चुनें।',
          'हर संपत्ति की रकम जाँचें।',
          '“मूल्यह्रास पोस्ट करें” चुनें, एक जर्नल एंट्री बनेगी।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.assets.categories',
    category: 'accounting',
    route: '/fixed-assets/categories',
    allOf: ['fixedassets.view'],
    featureGate: 'fixed_assets',
    related: ['web.assets.register'],
    en: {
      title: 'Asset categories',
      description: 'Groups of similar assets with their useful life, method and rates.',
      synonyms: ['useful life', 'schedule ii life', 'depreciation rates', 'asset groups'],
      guide: {
        steps: [
          'Open Fixed assets, then Categories.',
          'Choose Add category.',
          'Pick a starting point to fill in the usual life and rates.',
          'Check the figures with your accountant and save.',
        ],
      },
    },
    hi: {
      title: 'संपत्ति श्रेणियाँ',
      description: 'एक जैसी संपत्तियों के समूह, उनका जीवन, विधि और दरें।',
      synonyms: ['उपयोगी जीवन', 'मूल्यह्रास दर'],
      guide: {
        steps: [
          '“स्थायी संपत्तियाँ” में “श्रेणियाँ” खोलें।',
          '“श्रेणी जोड़ें” चुनें।',
          '“यहाँ से शुरू करें” से आम जीवन और दरें भरें।',
          'अकाउंटेंट से जाँचकर सेव करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.assets.tax',
    category: 'accounting',
    route: '/fixed-assets/income-tax',
    allOf: ['fixedassets.view'],
    featureGate: 'fixed_assets',
    related: ['web.assets.depreciation'],
    en: {
      title: 'Income-tax depreciation',
      description: 'Year-wise working of income-tax depreciation by rate, for your return.',
      synonyms: ['block of assets', 'income tax blocks', '180 days rule', 'tax wdv'],
      guide: {
        steps: [
          'Open Fixed assets, then Income-tax working.',
          'Pick the year.',
          'Enter the opening value from your last return for each rate.',
          'Use the figures in your return after your accountant checks them.',
        ],
      },
    },
    hi: {
      title: 'आयकर मूल्यह्रास',
      description: 'रिटर्न के लिए दर के हिसाब से साल की आयकर मूल्यह्रास गणना।',
      synonyms: ['एसेट ब्लॉक', 'आयकर ब्लॉक'],
      guide: {
        steps: [
          '“स्थायी संपत्तियाँ” में “आयकर गणना” खोलें।',
          'साल चुनें।',
          'हर दर का शुरुआती मूल्य पिछली रिटर्न से लिखें।',
          'अकाउंटेंट से जाँचकर रिटर्न में इस्तेमाल करें।',
        ],
      },
    },
  }),
];
