import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const VIEW = ['inventory.view'];
const CREATE = ['inventory.view', 'inventory.create'];
const REVIEW_TIP_EN = 'If your company sends documents for review, Post becomes Submit for review.';
const REVIEW_TIP_HI = 'अगर आपकी कंपनी में समीक्षा चालू है तो “पोस्ट करें” की जगह “समीक्षा के लिए जमा करें” दिखता है।';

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
      synonyms: ['stock summary', 'stock on hand', 'stock balance', 'closing stock quantity', 'godown wise stock', 'current stock', 'stock report', 'stock movement', 'item movement', 'inward outward', 'stock in out report', 'stock flow', 'item ledger', 'overstock', 'above maximum'],
      guide: {
        steps: [
          'Open Inventory from the left menu. Stock is the first tab.',
          'Pick the As of date to see stock on that day.',
          'Switch between By item and By godown to change the grouping.',
          'Turn on Low stock only to see items at or below their reorder level.',
          'Open an item to see every movement with a running balance.',
        ],
        tips: ['Value uses the valuation method set in Settings, Inventory.', 'One item can have its own value method: open the item and choose How this item is valued.', 'An item with no cost recorded shows an incomplete value.'],
      },
    },
    hi: {
      title: 'स्टॉक',
      description: 'आपके पास हर आइटम की मात्रा और कीमत, आइटम या गोदाम के हिसाब से, किसी भी तारीख तक।',
      synonyms: ['स्टॉक', 'माल कितना है', 'stock kitna hai', 'stock summary', 'गोदाम वार स्टॉक', 'स्टॉक हलचल', 'maal aaya gaya', 'आवक जावक'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “इन्वेंटरी” खोलें। “स्टॉक” पहला टैब है।',
          '“इस तारीख तक” तारीख चुनकर उस दिन का स्टॉक देखें।',
          '“आइटम के अनुसार” और “गोदाम के अनुसार” के बीच बदलकर समूह बदलें।',
          '“केवल कम स्टॉक” चालू करें, फिर रीऑर्डर स्तर या उससे कम वाले आइटम दिखेंगे।',
          'किसी आइटम को खोलकर हर हलचल और चालू शेष देखें।',
        ],
        tips: ['कीमत “सेटिंग” के “इन्वेंटरी” में चुनी विधि से निकलती है।', 'किसी एक आइटम का अलग तरीका रखना हो तो उसे खोलकर “इस आइटम का मूल्य कैसे निकलता है” देखें।', 'जिस आइटम की लागत दर्ज नहीं, उसकी कीमत अधूरी दिखती है।'],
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
          '“इन्वेंटरी” खोलें, फिर “ट्रांसफ़र”।',
          'नंबर या विवरण से खोजें, या स्थिति से फ़िल्टर करें।',
          'ट्रांसफर खोलकर देखें, “पोस्ट करें”, “निरस्त करें” या “हटाएँ” चुनें।',
          'गोदामों के बीच माल भेजने के लिए “नया ट्रांसफ़र” दबाएँ।',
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
          '“ट्रांसफ़र” टैब पर “नया ट्रांसफ़र” दबाएँ।',
          '“इस गोदाम से” और “इस गोदाम में” चुनें। दोनों अलग होने चाहिए।',
          'आइटम और मात्रा के साथ लाइनें जोड़ें। उपलब्ध स्टॉक साथ में दिखता है।',
          '“ड्राफ़्ट सहेजें” दबाएँ, या माल हिलाने के लिए “सहेजें और पोस्ट करें”।',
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
          '“सेटिंग”, “सुविधाएँ” में “बैच”, expiry dates and serial numbers चालू करें।',
          'आइटम खोलें और “हिसाब कैसे रखें” में “बैच” या “सीरियल नंबर” चुनें।',
          'खरीद बिल पर बैच या सीरियल नंबर लिखें।',
          '“इन्वेंटरी” में “बैच” खोलें और देखें क्या बचा है।',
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
          '“इन्वेंटरी” खोलें, फिर “समायोजन”।',
          'नंबर या विवरण से खोजें, या स्थिति से फ़िल्टर करें।',
          'समायोजन खोलकर देखें, “पोस्ट करें”, “निरस्त करें” या “हटाएँ” चुनें।',
          'स्टॉक ठीक करने के लिए “नया समायोजन” दबाएँ।',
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
          '“समायोजन” टैब पर “नया समायोजन” दबाएँ।',
          'गोदाम और तारीख चुनें।',
          'आइटम, दिशा “अंदर” या “बाहर”, और मात्रा के साथ लाइनें जोड़ें।',
          'कारण विवरण में लिखें, फिर “ड्राफ़्ट सहेजें” या “सहेजें और पोस्ट करें”।',
        ],
        tips: ['“बाहर” से स्टॉक शून्य से नीचे नहीं जा सकता।', REVIEW_TIP_HI],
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
          '“इन्वेंटरी” खोलें, फिर “गोदाम”।',
          '“नया गोदाम” दबाकर नाम, कोड और पता भरें।',
          '“डिफ़ॉल्ट बनाएँ” से चुनें कि कुछ न चुनने पर माल कहाँ जाए।',
          'जो गोदाम काम में नहीं, उसे “निष्क्रिय करें” चुनें।',
        ],
        tips: ['एक से ज़्यादा जगह माल रखने के लिए “सेटिंग” में “एक से ज़्यादा गोदाम” चालू करें।'],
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
        'second unit', 'box and piece', 'alternate unit', 'unit conversion', 'free quantity', 'buy one get one', 'scheme', 'maximum stock', 'short name',
      ],
      guide: {
        steps: [
          'Open Inventory, then Items.',
          'Search by name or code to find an item.',
          'Choose New item and fill the name, unit, selling rate and GST rate.',
          'Set an HSN/SAC code and a reorder level if you track stock.',
          'Save. The item is then available on invoices and bills.',
        ],
        tips: [
          'Deactivate an item instead of deleting it.',
          'Stock quantity is on the Stock tab, not here.',
          'To sell by box and by piece, turn on Two units for one item under Settings, Features, then set the second unit on the item.',
          'For offers such as buy 10, get 1, turn on Free goods on bills under Settings, Features, then set the offer on the item.',
        ],
      },
    },
    hi: {
      title: 'आइटम',
      description: 'आपके प्रोडक्ट और सेवाओं की सूची: नाम, यूनिट, दर, टैक्स और रीऑर्डर स्तर।',
      synonyms: ['सामान की सूची', 'माल सूची', 'maal list', 'product list', 'आइटम', 'प्रोडक्ट लिस्ट', 'item master'],
      guide: {
        steps: [
          '“इन्वेंटरी” खोलें, फिर “आइटम”।',
          'नाम या कोड से सर्च करके आइटम खोजें।',
          '“नया आइटम” दबाकर नाम, यूनिट, बिक्री दर और GST दर भरें।',
          'स्टॉक रखते हों तो HSN/SAC कोड और रीऑर्डर स्तर डालें।',
          '“सहेजें” चुनें। आइटम इनवॉइस और बिल में मिलने लगता है।',
        ],
        tips: [
          'आइटम मिटाने की जगह “निष्क्रिय करें” चुनें।',
          'स्टॉक की मात्रा “स्टॉक” टैब में है, यहाँ नहीं।',
          'डिब्बे और पीस दोनों में बेचना हो तो “सुविधाएँ” में “एक आइटम की दो यूनिट (डिब्बा और पीस)” चालू करें।',
          '10 पर 1 मुफ़्त जैसे ऑफ़र के लिए “सुविधाएँ” में “बिल पर मुफ़्त माल (10 खरीदें, 1 मुफ़्त)” चालू करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.item_groups',
    category: 'inventory',
    route: '/masters/item-groups',
    allOf: ['masters.view', 'inventory.view'],
    featureGate: 'inventory',
    related: ['web.inventory.items', 'web.inventory.stock'],
    en: {
      title: 'Item groups',
      description: 'Groups and categories that sort your products, so lists and stock reports can be narrowed to one of them.',
      synonyms: ['product group', 'product category', 'item category', 'item type list', 'stock group', 'brand list', 'sort items'],
      guide: {
        steps: [
          'Open Masters, then Item groups.',
          'Choose New group or category and give it a name.',
          'Open an item and pick its group and category.',
          'On Items and on Stock, use the group and category filters.',
        ],
        tips: ['A group that is no longer used can be made inactive.'],
      },
    },
    hi: {
      title: 'आइटम समूह',
      description: 'समूह और श्रेणियाँ, जिनसे सामान की सूची और स्टॉक रिपोर्ट छाँटी जाती है।',
      synonyms: ['सामान का समूह', 'श्रेणी', 'maal ka group', 'product category', 'item group'],
      guide: {
        steps: [
          '“मास्टर्स” खोलें, फिर “आइटम समूह”।',
          '“नया समूह या श्रेणी” चुनें और नाम लिखें।',
          'आइटम खोलकर उसका समूह और श्रेणी चुनें।',
          '“आइटम” और “स्टॉक” में समूह और श्रेणी से छाँटें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.counts',
    category: 'inventory',
    route: '/inventory/counts',
    allOf: VIEW,
    featureGate: 'inventory',
    related: ['web.inventory.stock', 'web.inventory.adjustments'],
    en: {
      title: 'Stock counting',
      description: 'Count what is on the shelf, compare it with the books and correct the difference.',
      synonyms: ['physical stock', 'stock taking', 'stock count sheet', 'physical verification', 'stock audit', 'count stock', 'inventory count', 'cycle count', 'stock mismatch'],
      guide: {
        steps: [
          'Open Inventory, then Counting, and choose New counting sheet.',
          'Pick the date and which items to count.',
          'Type what you find beside each item. Print a blank sheet if you count on paper.',
          'Choose Finish counting.',
          'Open the stock adjustment it made, check it and post it.',
        ],
        tips: ['An item you do not count is left as it is.', 'Turn on Show what the books say to see the differences while counting.'],
      },
    },
    hi: {
      title: 'स्टॉक की गिनती',
      description: 'अलमारी का माल गिनें, खातों से मिलाएँ और अंतर ठीक करें।',
      synonyms: ['स्टॉक गिनना', 'माल की गिनती', 'maal ginna', 'physical stock', 'stock milana', 'stock taking'],
      guide: {
        steps: [
          '“इन्वेंटरी” में “गिनती” खोलें और “नई गिनती शीट” चुनें।',
          'तारीख और गिनने वाले आइटम चुनें।',
          'हर आइटम के आगे लिखें कि कितना मिला। कागज़ पर गिनना हो तो “खाली शीट छापें” चुनें।',
          '“गिनती पूरी करें” चुनें।',
          'इससे बना स्टॉक समायोजन खोलें, जाँचें और पोस्ट करें।',
        ],
        tips: ['जो आइटम नहीं गिना, वह जैसा है वैसा रहता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.barcodes',
    category: 'inventory',
    route: '/inventory/barcodes',
    allOf: VIEW,
    featureGate: 'barcodes',
    related: ['web.inventory.items', 'web.inventory.counts'],
    en: {
      title: 'Barcodes and labels',
      description: 'Give items a barcode, print labels, and read the labels of a weighing scale.',
      synonyms: ['barcode', 'print barcode', 'barcode label', 'sticker printing', 'price tag', 'mrp sticker', 'scan item', 'scanner', 'weighing scale', 'weight label', 'ean', 'qr sticker'],
      guide: {
        steps: [
          'Turn on Barcodes and labels under Settings, Features.',
          'Open Inventory, then Barcode labels.',
          'Add the items, then choose Give them numbers for those with no barcode.',
          'Set how many labels of each, pick the label size and print.',
          'On an invoice or bill, click the scan box and scan the packet.',
        ],
        tips: ['For a weighing scale, open Weighing scale on the same page and copy its settings once.'],
      },
    },
    hi: {
      title: 'बारकोड और लेबल',
      description: 'आइटम को बारकोड दें, लेबल छापें और तौल मशीन के लेबल पढ़ें।',
      synonyms: ['बारकोड', 'लेबल छापना', 'स्टिकर', 'barcode print', 'sticker chhapna', 'taul machine', 'स्कैन'],
      guide: {
        steps: [
          '“सेटिंग” की “सुविधाएँ” में “बारकोड और लेबल” चालू करें।',
          '“इन्वेंटरी” में “बारकोड लेबल” खोलें।',
          'आइटम जोड़ें। जिनका बारकोड नहीं है, उनके लिए “उन्हें नंबर दें” चुनें।',
          'हर एक के कितने लेबल चाहिए लिखें, लेबल का आकार चुनें और छापें।',
          'इनवॉइस या बिल में स्कैन वाले खाने पर क्लिक करके पैकेट स्कैन करें।',
        ],
        tips: ['तौल मशीन के लिए इसी पेज पर “तौल मशीन” खोलें और उसकी सेटिंग एक बार भरें।'],
      },
    },
  }),
  webEntry({
    id: 'web.inventory.packing',
    category: 'inventory',
    route: '/inventory/packing',
    allOf: VIEW,
    featureGate: 'packing_material',
    related: ['web.inventory.items', 'web.inventory.stock'],
    en: {
      title: 'Packing material',
      description: 'Say which box, bag or tape goes with which goods, so it leaves stock with every sale.',
      synonyms: ['packing material', 'packaging stock', 'box stock', 'carton', 'bag', 'tape', 'wrapping', 'packing used', 'packaging consumption'],
      guide: {
        steps: [
          'Turn on Packing material under Settings, Features.',
          'Add your boxes and bags as items.',
          'Open Inventory, then Packing material, and choose Add an item.',
          'Pick the goods, then the material and how much goes with them.',
          'Open How much was used to see what each day of sales took.',
        ],
        tips: ['Low packing material shows on the Stock tab like any other item.'],
      },
    },
    hi: {
      title: 'पैकिंग सामग्री',
      description: 'बताएँ कि किस माल के साथ कौन सा डिब्बा, थैला या टेप लगता है, ताकि हर बिक्री पर वह स्टॉक से घटे।',
      synonyms: ['पैकिंग', 'डिब्बा', 'थैला', 'packing material', 'dabba stock', 'carton'],
      guide: {
        steps: [
          '“सेटिंग” की “सुविधाएँ” में “पैकिंग सामग्री” चालू करें।',
          'अपने डिब्बे और थैले आइटम के रूप में जोड़ें।',
          '“इन्वेंटरी” में “पैकिंग सामग्री” खोलें और “आइटम जोड़ें” चुनें।',
          'माल चुनें, फिर सामग्री और वह कितनी लगती है।',
          '“कितना लगा” खोलकर देखें कि बिक्री में कितनी सामग्री लगी।',
        ],
      },
    },
  }),
];
