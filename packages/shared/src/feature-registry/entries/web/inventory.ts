import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const VIEW = ['inventory.view'];
const CREATE = ['inventory.view', 'inventory.create'];
const REVIEW_TIP_EN = 'If your company sends documents for review, Post becomes Submit for review.';
const REVIEW_TIP_HI = 'अगर आपकी कंपनी में समीक्षा चालू है तो Post की जगह Submit for review दिखता है।';

export const inventoryEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.inventory.stock',
    category: 'inventory',
    route: '/inventory/stock',
    allOf: VIEW,
    featureGate: 'inventory',
    related: ['web.inventory.items', 'web.inventory.godowns', 'web.inventory.adjustments', 'web.inventory.transfers', 'web.reports.stock_valuation', 'web.reports.low_stock'],
    en: {
      title: 'Stock',
      description: 'Quantity and value of every item you hold, by item or by godown, as of any date.',
      synonyms: ['stock summary', 'stock on hand', 'stock balance', 'closing stock quantity', 'godown wise stock', 'current stock', 'stock report', 'stock movement', 'item movement', 'inward outward', 'stock in out report', 'stock flow', 'item ledger'],
      guide: {
        steps: [
          'Open Inventory from the left menu. Stock is the first tab.',
          'Pick the As of date to see stock on that day.',
          'Switch between By item and By godown to change the grouping.',
          'Turn on Low stock only to see items at or below their reorder level.',
          'Open an item to see every movement with a running balance.',
        ],
        tips: ['Value uses the valuation method set in Settings, Inventory.', 'An item with no cost recorded shows an incomplete value.'],
      },
    },
    hi: {
      title: 'स्टॉक',
      description: 'आपके पास हर आइटम की मात्रा और कीमत, आइटम या गोदाम के हिसाब से, किसी भी तारीख तक।',
      synonyms: ['स्टॉक', 'माल कितना है', 'stock kitna hai', 'stock summary', 'गोदाम वार स्टॉक', 'स्टॉक हलचल', 'maal aaya gaya', 'आवक जावक'],
      guide: {
        steps: [
          'बाएँ मेन्यू से Inventory खोलें। Stock पहला टैब है।',
          'As of तारीख चुनकर उस दिन का स्टॉक देखें।',
          'By item और By godown के बीच बदलकर समूह बदलें।',
          'Low stock only चालू करें, फिर रीऑर्डर स्तर या उससे कम वाले आइटम दिखेंगे।',
          'किसी आइटम को खोलकर हर हलचल और चालू शेष देखें।',
        ],
        tips: ['कीमत Settings के Inventory में चुनी विधि से निकलती है।', 'जिस आइटम की लागत दर्ज नहीं, उसकी कीमत अधूरी दिखती है।'],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.transfers',
    category: 'inventory',
    route: '/inventory/transfers',
    allOf: VIEW,
    featureGate: 'inventory',
    related: ['web.inventory.transfer.create', 'web.inventory.godowns', 'web.inventory.stock'],
    en: {
      title: 'Stock transfers',
      description: 'Movements of stock from one godown to another, with status and numbers.',
      synonyms: ['godown transfer', 'transfer list', 'move stock', 'warehouse transfer', 'inter godown transfer'],
      guide: {
        steps: [
          'Open Inventory, then Transfers.',
          'Search by number or narration, or filter by status.',
          'Open a transfer to view, post, void or discard it.',
          'Choose New transfer to move stock between godowns.',
        ],
        tips: ['A transfer needs two different godowns.', 'Only posted transfers move stock.'],
      },
    },
    hi: {
      title: 'स्टॉक ट्रांसफर',
      description: 'एक गोदाम से दूसरे गोदाम में माल के ट्रांसफर, स्थिति और नंबर के साथ।',
      synonyms: ['गोदाम ट्रांसफर', 'माल ट्रांसफर', 'godown transfer', 'maal transfer'],
      guide: {
        steps: [
          'Inventory खोलें, फिर Transfers।',
          'नंबर या विवरण से खोजें, या स्थिति से फ़िल्टर करें।',
          'ट्रांसफर खोलकर देखें, Post, Void या Discard करें।',
          'गोदामों के बीच माल भेजने के लिए New transfer दबाएँ।',
        ],
        tips: ['ट्रांसफर के लिए दो अलग गोदाम चाहिए।', 'सिर्फ़ पोस्ट हुए ट्रांसफर से माल हिलता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.transfer.create',
    kind: 'action',
    category: 'inventory',
    route: '/inventory/transfers/new',
    allOf: CREATE,
    featureGate: 'inventory',
    related: ['web.inventory.transfers', 'web.inventory.godowns'],
    en: {
      title: 'New stock transfer',
      description: 'Move stock from one godown to another: choose the godowns, add items and quantities.',
      synonyms: ['create transfer', 'transfer stock', 'move stock between godowns', 'new godown transfer'],
      guide: {
        steps: [
          'Choose New transfer on the Transfers tab.',
          'Pick the From godown and the To godown. They must differ.',
          'Add lines with the item and quantity. Available stock shows beside each.',
          'Choose Save draft, or Save and post to move the stock.',
        ],
        tips: ['Quantity above what is available is blocked.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया स्टॉक ट्रांसफर',
      description: 'एक गोदाम से दूसरे में माल भेजें: गोदाम चुनें, आइटम और मात्रा जोड़ें।',
      synonyms: ['ट्रांसफर बनाओ', 'माल भेजो गोदाम में', 'transfer banao', 'new transfer'],
      guide: {
        steps: [
          'Transfers टैब पर New transfer दबाएँ।',
          'From godown और To godown चुनें। दोनों अलग होने चाहिए।',
          'आइटम और मात्रा के साथ लाइनें जोड़ें। उपलब्ध स्टॉक साथ में दिखता है।',
          'Save draft दबाएँ, या माल हिलाने के लिए Save and post।',
        ],
        tips: ['उपलब्ध से ज़्यादा मात्रा रोक दी जाती है।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.batches',
    category: 'inventory',
    route: '/inventory/batches',
    allOf: VIEW,
    featureGate: 'stock_batches',
    related: ['web.inventory.stock'],
    en: {
      title: 'Batches and serial numbers',
      description: 'Stock by batch or serial number, what is about to expire, and who received each one.',
      synonyms: ['batch', 'lot number', 'expiry date', 'expired stock', 'serial number', 'imei', 'medicine expiry', 'recall', 'warranty lookup'],
      guide: {
        steps: [
          'Turn on Batches, expiry dates and serial numbers under Settings, Features.',
          'Open an item and set Keep track by to Batch or Serial number.',
          'Enter the batches or serial numbers on purchase bills.',
          'Open Inventory, then Batches, to see what is left and what is expiring.',
          'Choose a batch to see its suppliers and customers.',
        ],
        tips: ['On a sale, the batch that expires first is used unless you choose another.'],
      },
    },
    hi: {
      title: 'बैच और सीरियल नंबर',
      description: 'बैच या सीरियल नंबर से स्टॉक, क्या जल्द एक्सपायर होगा, और किसे कौन सा मिला।',
      synonyms: ['बैच', 'एक्सपायरी', 'सीरियल नंबर', 'dawa ki expiry'],
      guide: {
        steps: [
          'Settings, Features में Batches, expiry dates and serial numbers चालू करें।',
          'आइटम खोलें और Keep track by में Batch या Serial number चुनें।',
          'खरीद बिल पर बैच या सीरियल नंबर लिखें।',
          'Inventory में Batches खोलें और देखें क्या बचा है।',
          'सप्लायर और ग्राहक देखने के लिए बैच चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.adjustments',
    category: 'inventory',
    route: '/inventory/adjustments',
    allOf: VIEW,
    featureGate: 'inventory',
    related: ['web.inventory.adjustment.create', 'web.inventory.stock'],
    en: {
      title: 'Stock adjustments',
      description: 'Corrections to stock quantity for shortage, damage or found stock.',
      synonyms: ['stock adjustment', 'shortage', 'damage', 'write off stock', 'stock correction', 'physical stock count'],
      guide: {
        steps: [
          'Open Inventory, then Adjustments.',
          'Search by number or narration, or filter by status.',
          'Open an adjustment to view, post, void or discard it.',
          'Choose New adjustment to correct stock.',
        ],
        tips: ['Only posted adjustments change stock.'],
      },
    },
    hi: {
      title: 'स्टॉक समायोजन',
      description: 'कमी, टूट-फूट या मिले माल के लिए स्टॉक मात्रा में सुधार।',
      synonyms: ['स्टॉक समायोजन', 'माल में कमी', 'stock adjust', 'maal kam hai'],
      guide: {
        steps: [
          'Inventory खोलें, फिर Adjustments।',
          'नंबर या विवरण से खोजें, या स्थिति से फ़िल्टर करें।',
          'समायोजन खोलकर देखें, Post, Void या Discard करें।',
          'स्टॉक ठीक करने के लिए New adjustment दबाएँ।',
        ],
        tips: ['सिर्फ़ पोस्ट हुए समायोजन से स्टॉक बदलता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.adjustment.create',
    kind: 'action',
    category: 'inventory',
    route: '/inventory/adjustments/new',
    allOf: CREATE,
    featureGate: 'inventory',
    related: ['web.inventory.adjustments', 'web.inventory.stock'],
    en: {
      title: 'New stock adjustment',
      description: 'Correct stock after a count: add or reduce quantity of items in a godown.',
      synonyms: ['create adjustment', 'adjust stock', 'reduce stock', 'increase stock', 'record damaged goods'],
      guide: {
        steps: [
          'Choose New adjustment on the Adjustments tab.',
          'Pick the godown and the date.',
          'Add lines with the item, direction In or Out, and quantity.',
          'Add a narration saying why, then Save draft or Save and post.',
        ],
        tips: ['Out cannot take stock below zero.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया स्टॉक समायोजन',
      description: 'गिनती के बाद स्टॉक ठीक करें: गोदाम में आइटम की मात्रा बढ़ाएँ या घटाएँ।',
      synonyms: ['समायोजन बनाओ', 'स्टॉक घटाओ', 'adjustment banao', 'stock badlo'],
      guide: {
        steps: [
          'Adjustments टैब पर New adjustment दबाएँ।',
          'गोदाम और तारीख चुनें।',
          'आइटम, दिशा In या Out, और मात्रा के साथ लाइनें जोड़ें।',
          'कारण विवरण में लिखें, फिर Save draft या Save and post।',
        ],
        tips: ['Out से स्टॉक शून्य से नीचे नहीं जा सकता।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.godowns',
    category: 'inventory',
    route: '/inventory/godowns',
    allOf: VIEW,
    featureGate: 'inventory',
    related: ['web.inventory.stock', 'web.inventory.transfers'],
    en: {
      title: 'Godowns',
      description: 'The places you keep stock: add, rename, deactivate and choose the default.',
      synonyms: ['warehouses', 'store locations', 'godown list', 'storage locations', 'add godown'],
      guide: {
        steps: [
          'Open Inventory, then Godowns.',
          'Choose New godown and enter a name, code and address.',
          'Use Make default to pick where stock goes when none is chosen.',
          'Deactivate a godown you no longer use.',
        ],
        tips: ['Keeping stock in more than one place needs the Multiple godowns feature in Settings.'],
      },
    },
    hi: {
      title: 'गोदाम',
      description: 'जहाँ आप माल रखते हैं: जोड़ें, नाम बदलें, बंद करें और डिफ़ॉल्ट चुनें।',
      synonyms: ['गोदाम', 'godown list', 'warehouse', 'माल रखने की जगह'],
      guide: {
        steps: [
          'Inventory खोलें, फिर Godowns।',
          'New godown दबाकर नाम, कोड और पता भरें।',
          'Make default से चुनें कि कुछ न चुनने पर माल कहाँ जाए।',
          'जो गोदाम काम में नहीं, उसे Deactivate करें।',
        ],
        tips: ['एक से ज़्यादा जगह माल रखने के लिए Settings में Multiple godowns चालू करें।'],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.items',
    category: 'inventory',
    route: '/masters/items',
    aliasRoutes: ['/inventory/items'],
    allOf: ['masters.view', 'inventory.view'],
    related: ['web.inventory.stock', 'web.accounting.hsnCodes', 'web.accounting.taxRates'],
    en: {
      title: 'Items',
      description: 'Your product and service master: names, units, rates, tax and reorder levels.',
      synonyms: [
        'product listing', 'stock listing', 'item list', 'inventory list', 'goods list', 'product master',
        'item master', 'products', 'SKU list', 'stock list', 'add product', 'create item',
      ],
      guide: {
        steps: [
          'Open Inventory, then Items.',
          'Search by name or code to find an item.',
          'Choose New item and fill the name, unit, selling rate and GST rate.',
          'Set an HSN/SAC code and a reorder level if you track stock.',
          'Save. The item is then available on invoices and bills.',
        ],
        tips: ['Deactivate an item instead of deleting it.', 'Stock quantity is on the Stock tab, not here.'],
      },
    },
    hi: {
      title: 'आइटम',
      description: 'आपके प्रोडक्ट और सेवाओं की सूची: नाम, यूनिट, दर, टैक्स और रीऑर्डर स्तर।',
      synonyms: ['सामान की सूची', 'माल सूची', 'maal list', 'product list', 'आइटम', 'प्रोडक्ट लिस्ट', 'item master'],
      guide: {
        steps: [
          'Inventory खोलें, फिर Items।',
          'नाम या कोड से सर्च करके आइटम खोजें।',
          'New item दबाकर नाम, यूनिट, बिक्री दर और GST दर भरें।',
          'स्टॉक रखते हों तो HSN/SAC कोड और रीऑर्डर स्तर डालें।',
          'Save करें। आइटम इनवॉइस और बिल में मिलने लगता है।',
        ],
        tips: ['आइटम मिटाने की जगह Deactivate करें।', 'स्टॉक की मात्रा Stock टैब में है, यहाँ नहीं।'],
      },
    },
  }),
];
