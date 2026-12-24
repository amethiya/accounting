import { webEntry } from './define.js';
import type { FeatureEntry, FeatureGuide } from '../../types.js';

interface Lang {
  title: string;
  description: string;
  synonyms: string[];
  guide: FeatureGuide;
}

const EXPORT_EN = 'Use Export for Excel or PDF after you confirm, or Print.';
const EXPORT_HI = 'पुष्टि के बाद Excel या PDF के लिए “एक्सपोर्ट”, या “प्रिंट” दबाएँ।';

const en: Record<'stock_valuation' | 'low_stock', Lang> = {
  stock_valuation: {
    title: 'Stock valuation',
    description: 'Value of stock on hand on a date, by item, using your valuation method.',
    synonyms: ['stock value', 'inventory valuation', 'closing stock value', 'stock valuation report', 'value of stock', 'stock worth'],
    guide: {
      steps: [
        'Open Inventory, then Reports, then Valuation.',
        'Pick the As of date. The method in force (for example weighted average) shows at the top.',
        'Pick a godown if you keep more than one, or search for an item.',
        'Check the Total row. It equals the closing stock in the balance sheet on the same date.',
        'A Cost missing flag means no cost is known yet, so that item is valued at last cost or zero.',
        EXPORT_EN,
      ],
      tips: ['Only people who can view accounts see values.', 'The balance sheet closing stock line links here with its date.'],
    },
  },
  low_stock: {
    title: 'Low stock',
    description: 'Items at or below their reorder level, so you know what to buy.',
    synonyms: ['reorder report', 'low stock', 'out of stock', 'items to reorder', 'shortage list', 'reorder list'],
    guide: {
      steps: [
        'Open Inventory, then Reports, then Low stock.',
        'Pick a godown if you keep more than one.',
        'Read On hand, Reorder level and Shortfall. The biggest shortfall is first.',
        'Click an item to see its movements.',
        EXPORT_EN,
      ],
      tips: ['No money is shown here, so every stock user can open it.', 'Set an item reorder level on the item to see it here.'],
    },
  },
};

const hi: Record<'stock_valuation' | 'low_stock', Lang> = {
  stock_valuation: {
    title: 'स्टॉक मूल्यांकन',
    description: 'किसी तारीख पर हाथ में स्टॉक की कीमत, आइटम के हिसाब से।',
    synonyms: ['स्टॉक मूल्यांकन', 'stock ki value', 'closing stock value', 'माल की कीमत'],
    guide: {
      steps: [
        '“इन्वेंटरी” खोलें, फिर “रिपोर्ट”, फिर “मूल्यांकन”।',
        '“इस तारीख तक” तारीख चुनें। चालू विधि (जैसे भारित औसत) ऊपर दिखती है।',
        'एक से ज़्यादा गोदाम हों तो गोदाम चुनें, या आइटम खोजें।',
        'कुल की पंक्ति देखें। यह उसी तारीख की बैलेंस शीट के क्लोज़िंग स्टॉक के बराबर है।',
        '“लागत नहीं” का निशान बताता है कि लागत ज्ञात नहीं, इसलिए आखिरी लागत या शून्य लगी है।',
        EXPORT_HI,
      ],
      tips: ['कीमतें सिर्फ़ खाते देख सकने वाले लोग देखते हैं।', 'बैलेंस शीट की क्लोज़िंग स्टॉक लाइन तारीख के साथ यहाँ खुलती है।'],
    },
  },
  low_stock: {
    title: 'कम स्टॉक',
    description: 'रीऑर्डर स्तर या उससे कम वाले आइटम, ताकि पता चले क्या खरीदना है।',
    synonyms: ['कम स्टॉक', 'stock khatam', 'low stock', 'reorder list'],
    guide: {
      steps: [
        '“इन्वेंटरी” खोलें, फिर “रिपोर्ट”, फिर “कम स्टॉक”।',
        'एक से ज़्यादा गोदाम हों तो गोदाम चुनें।',
        '“हाथ में”, “दोबारा ऑर्डर का स्तर” और “कमी” पढ़ें। सबसे बड़ी कमी सबसे ऊपर है।',
        'किसी आइटम की हलचल देखने के लिए उसे दबाएँ।',
        EXPORT_HI,
      ],
      tips: ['यहाँ कोई रकम नहीं दिखती, इसलिए हर स्टॉक यूज़र इसे खोल सकता है।', 'यहाँ दिखने के लिए आइटम पर रीऑर्डर स्तर भरें।'],
    },
  },
};

/** T-1724: the two stock reports with their own screens. Summary, godown-wise and movement are views of web.inventory.stock. */
export const reportsStockEntries: FeatureEntry[] = [
  {
    ...webEntry({
      id: 'web.reports.stock_valuation',
      category: 'reports',
      route: '/inventory/reports/valuation',
      allOf: ['inventory.view', 'accounting.view'],
      featureGate: 'inventory',
      related: ['web.inventory.stock', 'web.reports.low_stock', 'web.reports.balance_sheet'],
      en: en.stock_valuation,
      hi: hi.stock_valuation,
    }),
    kind: 'report' as const,
    reportKey: 'stock_valuation',
  },
  {
    ...webEntry({
      id: 'web.reports.low_stock',
      category: 'reports',
      route: '/inventory/reports/low-stock',
      allOf: ['inventory.view'],
      featureGate: 'inventory',
      related: ['web.inventory.stock', 'web.reports.stock_valuation'],
      en: en.low_stock,
      hi: hi.low_stock,
    }),
    kind: 'report' as const,
    reportKey: 'low_stock',
  },
];
