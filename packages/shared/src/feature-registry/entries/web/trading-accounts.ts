import { webEntry } from './define.js';
import { PROFIT_VIEW_KEYS } from '../../../reports/access.js';
import type { FeatureEntry } from '../../types.js';

export const tradingAccountsEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.trading_accounts.report',
    category: 'reports',
    route: '/trading-accounts/report',
    allOf: [...PROFIT_VIEW_KEYS],
    featureGate: 'trading_accounts',
    related: ['web.trading_accounts.lines', 'web.trading_accounts.items'],
    en: {
      title: 'Trading account by line of business',
      description: 'Gross profit of each part of the business, side by side, with the total of your profit and loss account.',
      synonyms: ['separate trading account', 'multiple trading accounts', 'gross profit by department', 'branch wise trading account', 'division wise profit', 'trading and profit and loss', 'business line profit'],
      guide: {
        steps: [
          'Turn on Separate trading accounts under Settings, Features.',
          'Open Accounting, then Trading by line of business.',
          'Add your lines of business, then give items and accounts to them.',
          'Choose Trading accounts and pick the dates.',
        ],
        tips: ['Whatever is not given to a line shows under Not assigned, so the total always matches your profit and loss account.'],
      },
    },
    hi: {
      title: 'व्यवसाय के अनुसार ट्रेडिंग खाता',
      description: 'व्यवसाय के हर हिस्से का सकल लाभ, साथ-साथ, और कुल आपके लाभ-हानि खाते के बराबर।',
      synonyms: ['अलग ट्रेडिंग खाता', 'विभाग का लाभ', 'सकल लाभ', 'शाखा का लाभ'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “हर व्यवसाय का अलग ट्रेडिंग खाता” चालू करें।',
          '“लेखा” में “व्यवसाय के अनुसार ट्रेडिंग” खोलें।',
          'अपने व्यवसाय जोड़ें, फिर उन्हें आइटम और खाते दें।',
          '“ट्रेडिंग खाते” चुनें और तारीखें चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.trading_accounts.lines',
    category: 'accounting',
    route: '/trading-accounts/lines',
    allOf: ['accounting.view'],
    featureGate: 'trading_accounts',
    related: ['web.trading_accounts.report'],
    en: {
      title: 'Lines of business',
      description: 'The parts of the business that each get a trading account of their own.',
      synonyms: ['business lines', 'departments', 'divisions', 'segments', 'add line of business'],
      guide: {
        steps: [
          'Open Accounting, then Trading by line of business.',
          'Choose Lines of business.',
          'Choose Add line and type its name.',
        ],
      },
    },
    hi: {
      title: 'व्यवसाय की सूची',
      description: 'व्यवसाय के वे हिस्से जिनका अपना ट्रेडिंग खाता बनता है।',
      synonyms: ['विभाग', 'डिवीज़न', 'व्यवसाय जोड़ना'],
      guide: {
        steps: [
          '“लेखा” में “व्यवसाय के अनुसार ट्रेडिंग” खोलें।',
          '“व्यवसाय” चुनें।',
          '“व्यवसाय जोड़ें” चुनें और नाम लिखें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.trading_accounts.items',
    category: 'accounting',
    route: '/trading-accounts/items',
    allOf: ['accounting.view'],
    featureGate: 'trading_accounts',
    related: ['web.trading_accounts.lines', 'web.trading_accounts.ledgers'],
    en: {
      title: 'Items of each line of business',
      description: 'Give items to a line of business, so their sales, purchases and stock go there.',
      synonyms: ['assign items', 'item department', 'item line of business'],
      guide: {
        steps: [
          'Open Accounting, then Trading by line of business.',
          'Choose Items.',
          'Tick the items, choose the line, and give them to it.',
        ],
      },
    },
    hi: {
      title: 'हर व्यवसाय के आइटम',
      description: 'आइटम किसी व्यवसाय को दें, ताकि उनकी बिक्री, खरीद और स्टॉक वहीं जाए।',
      synonyms: ['आइटम बाँटना', 'आइटम का विभाग'],
      guide: {
        steps: [
          '“लेखा” में “व्यवसाय के अनुसार ट्रेडिंग” खोलें।',
          '“आइटम” चुनें।',
          'आइटम चुनें, व्यवसाय चुनें और उसे दें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.trading_accounts.ledgers',
    category: 'accounting',
    route: '/trading-accounts/ledgers',
    allOf: ['accounting.view'],
    featureGate: 'trading_accounts',
    related: ['web.trading_accounts.lines', 'web.trading_accounts.items'],
    en: {
      title: 'Accounts of each line of business',
      description: 'Give a direct expense or income account to one line of business.',
      synonyms: ['assign accounts', 'assign ledgers', 'direct expense by department', 'freight by line of business'],
      guide: {
        steps: [
          'Open Accounting, then Trading by line of business.',
          'Choose Accounts.',
          'Tick the accounts that belong wholly to one line, and give them to it.',
        ],
      },
    },
    hi: {
      title: 'हर व्यवसाय के खाते',
      description: 'प्रत्यक्ष खर्च या आय का खाता एक व्यवसाय को दें।',
      synonyms: ['खाते बाँटना', 'विभाग का खर्च'],
      guide: {
        steps: [
          '“लेखा” में “व्यवसाय के अनुसार ट्रेडिंग” खोलें।',
          '“खाते” चुनें।',
          'जो खाते पूरे एक व्यवसाय के हैं उन्हें चुनें और उसे दें।',
        ],
      },
    },
  }),
];
