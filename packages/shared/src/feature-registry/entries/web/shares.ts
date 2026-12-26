import { webEntry } from './define.js';
import { PROFIT_VIEW_KEYS } from '../../../reports/access.js';
import type { FeatureEntry } from '../../types.js';

export const sharesEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.shares.holdings',
    category: 'accounting',
    route: '/shares/holdings',
    allOf: ['accounting.view'],
    featureGate: 'share_accounts',
    related: ['web.shares.trades', 'web.shares.gains'],
    en: {
      title: 'Shares held',
      description: 'Shares and funds you hold, what they cost, and their value at the last price you typed.',
      synonyms: ['share holdings', 'portfolio', 'stock market', 'investments', 'mutual funds', 'demat', 'market value of shares'],
      guide: {
        steps: [
          'Turn on Share trading accounts under Settings, Features.',
          'Open Accounting, then Shares.',
          'Choose Update price to see what a holding is worth today.',
        ],
        tips: ['The books keep shares at cost. The value here is only for information.'],
      },
    },
    hi: {
      title: 'रखे हुए शेयर',
      description: 'आपके शेयर और फंड, उनकी लागत और आपके लिखे आखिरी भाव पर मूल्य।',
      synonyms: ['शेयर होल्डिंग', 'पोर्टफोलियो', 'निवेश', 'म्यूचुअल फंड', 'डीमैट'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “शेयर ट्रेडिंग खाते” चालू करें।',
          '“लेखा” में “शेयर” खोलें।',
          'आज का मूल्य देखने के लिए “भाव बदलें” चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.shares.trades',
    category: 'accounting',
    route: '/shares/trades',
    allOf: ['accounting.view'],
    featureGate: 'share_accounts',
    related: ['web.shares.holdings', 'web.shares.scrips'],
    en: {
      title: 'Share trades',
      description: 'Record shares bought and sold, same-day trades, bonus, split and dividend. The entries are made for you.',
      synonyms: ['buy shares', 'sell shares', 'intraday', 'bonus shares', 'stock split', 'dividend received', 'contract note', 'share broker', 'STT'],
      guide: {
        steps: [
          'Add the company under Companies and funds first.',
          'Open Accounting, then Shares, then Trades.',
          'Choose Record trade and pick what happened.',
          'Enter the quantity, rate, charges and STT from the contract note.',
          'To correct a trade, undo it and record it again.',
        ],
      },
    },
    hi: {
      title: 'शेयर के सौदे',
      description: 'शेयर की खरीद, बिक्री, उसी दिन के सौदे, बोनस, स्प्लिट और डिविडेंड दर्ज करें। एंट्री अपने आप बनती है।',
      synonyms: ['शेयर खरीदना', 'शेयर बेचना', 'इंट्राडे', 'बोनस शेयर', 'डिविडेंड', 'कॉन्ट्रैक्ट नोट'],
      guide: {
        steps: [
          'पहले “कंपनियाँ और फंड” में कंपनी जोड़ें।',
          '“लेखा”, “शेयर”, “सौदे” खोलें।',
          '“सौदा दर्ज करें” चुनें और बताएँ क्या हुआ।',
          'कॉन्ट्रैक्ट नोट से मात्रा, भाव, शुल्क और STT लिखें।',
          'सुधारने के लिए सौदा वापस लें और फिर दर्ज करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.shares.gains',
    category: 'reports',
    route: '/shares/gains',
    allOf: [...PROFIT_VIEW_KEYS],
    featureGate: 'share_accounts',
    related: ['web.shares.trades'],
    en: {
      title: 'Profit on shares by year',
      description: 'Short-term, long-term, trading and same-day profit on shares, with dividends, for one financial year.',
      synonyms: ['capital gains', 'short term capital gain', 'long term capital gain', 'STCG', 'LTCG', 'share profit', 'tax on shares', 'speculative income'],
      guide: {
        steps: [
          'Open Accounting, then Shares, then Profit by year.',
          'Pick the financial year.',
          'Give the list to your accountant for the tax return.',
        ],
        tips: ['The oldest shares are taken as sold first. This page shows profit, not the tax to pay.'],
      },
    },
    hi: {
      title: 'शेयर का साल का लाभ',
      description: 'एक वित्तीय वर्ष में शेयर का अल्पकालिक, दीर्घकालिक, ट्रेडिंग और उसी दिन का लाभ, डिविडेंड के साथ।',
      synonyms: ['पूँजीगत लाभ', 'कैपिटल गेन', 'शेयर का लाभ', 'शेयर पर टैक्स'],
      guide: {
        steps: [
          '“लेखा”, “शेयर”, “साल का लाभ” खोलें।',
          'वित्तीय वर्ष चुनें।',
          'टैक्स रिटर्न के लिए यह सूची अपने अकाउंटेंट को दें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.shares.scrips',
    category: 'accounting',
    route: '/shares/scrips',
    allOf: ['accounting.view'],
    featureGate: 'share_accounts',
    related: ['web.shares.trades'],
    en: {
      title: 'Companies and funds for shares',
      description: 'The shares and funds you trade, with ISIN, market price and the months for long-term.',
      synonyms: ['scrip master', 'share names', 'ISIN', 'share price list'],
      guide: {
        steps: [
          'Open Accounting, then Shares.',
          'Choose Companies and funds.',
          'Choose Add company or fund.',
        ],
      },
    },
    hi: {
      title: 'शेयर की कंपनियाँ और फंड',
      description: 'आपके शेयर और फंड, ISIN, बाज़ार भाव और दीर्घकालिक के महीनों के साथ।',
      synonyms: ['शेयर का नाम', 'ISIN', 'शेयर का भाव'],
      guide: {
        steps: [
          '“लेखा” में “शेयर” खोलें।',
          '“कंपनियाँ और फंड” चुनें।',
          '“कंपनी या फंड जोड़ें” चुनें।',
        ],
      },
    },
  }),
];
