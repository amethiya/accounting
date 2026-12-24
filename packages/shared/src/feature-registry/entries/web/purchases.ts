import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const VIEW = ['purchase.view'];
const CREATE = ['purchase.view', 'purchase.create'];
const REVIEW_TIP_EN = 'If your company sends documents for review, Post becomes Submit for review.';
const REVIEW_TIP_HI = 'अगर आपकी कंपनी में समीक्षा चालू है तो “पोस्ट करें” की जगह “समीक्षा के लिए जमा करें” दिखता है।';

export const purchasesEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.purchases.bills',
    category: 'purchases',
    route: '/purchase/bills',
    allOf: VIEW,
    related: ['web.purchases.bill.create', 'web.purchases.debitNotes', 'web.banking.payments', 'web.purchases.suppliers', 'web.reports.payables'],
    en: {
      title: 'Purchase bills',
      description: 'Bills received from your suppliers, with status, dues and input tax credit.',
      synonyms: ['bills', 'supplier bills', 'vendor bills', 'purchase invoices', 'purchase voucher', 'bills payable', 'purchase register list', 'bills to pay'],
      guide: {
        steps: [
          'Open Purchases from the left menu. Bills is the first tab.',
          'Search or filter by status, supplier and dates to find a bill.',
          'Open a bill to view, edit a draft, post it or cancel it.',
          'Choose New bill to enter another one.',
        ],
        tips: ['A posted bill cannot be edited. Cancel it or raise a debit note.', 'Pay a bill from Banking, Payments.'],
      },
    },
    hi: {
      title: 'खरीद बिल',
      description: 'सप्लायरों से मिले बिल, स्थिति, बकाया और इनपुट टैक्स क्रेडिट के साथ।',
      synonyms: ['खरीद बिल', 'सप्लायर बिल', 'purchase bill', 'kharid bill', 'vendor bill', 'purchase invoice'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “खरीद” खोलें। “बिल” पहला टैब है।',
          'स्थिति, सप्लायर और तारीख से सर्च या फ़िल्टर करके बिल खोजें।',
          'बिल खोलकर देखें, ड्राफ़्ट बदलें, “पोस्ट करें” चुनें या रद्द करें।',
          'नया बिल दर्ज करने के लिए “नया बिल” दबाएँ।',
        ],
        tips: ['पोस्ट हुआ बिल बदला नहीं जा सकता। उसे रद्द करें या डेबिट नोट बनाएँ।', 'बिल का भुगतान “बैंकिंग” के “भुगतान” से करें।'],
      },
    },
  }),
  webEntry({
    id: 'web.purchases.bill.create',
    kind: 'action',
    category: 'purchases',
    route: '/purchase/bills/new',
    allOf: CREATE,
    suggested: true,
    related: ['web.purchases.bills', 'web.banking.payments'],
    en: {
      title: 'New purchase bill',
      description: 'Enter a supplier bill: supplier, their bill number and items. GST and credit update as you go.',
      synonyms: ['enter bill', 'create purchase bill', 'add supplier bill', 'record purchase', 'book purchase', 'new purchase voucher', 'enter vendor bill'],
      guide: {
        steps: [
          'Choose New bill on the Bills tab, or Create then New bill on Home.',
          'Pick the Supplier. Use New supplier if they are not listed.',
          'Type the Supplier bill no. and check the bill date and Place of supply.',
          'Add items with Qty, Rate, Discount and GST. Totals show the credit and cost.',
          'Choose Save draft, or Save and post to enter it in the books.',
        ],
        tips: ['Posting enters the books and brings stock in.', 'Attach the supplier\'s file after saving the draft.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया खरीद बिल',
      description: 'सप्लायर का बिल दर्ज करें: सप्लायर, उनका बिल नंबर और आइटम। GST और क्रेडिट अपने आप बदलते हैं।',
      synonyms: ['बिल दर्ज करो', 'खरीद दर्ज करो', 'purchase bill daalo', 'kharid entry karo', 'supplier bill entry'],
      guide: {
        steps: [
          '“बिल” टैब पर “नया बिल” दबाएँ, या “होम” पर “बनाएँ” में “नया बिल” चुनें।',
          '“आपूर्तिकर्ता” चुनें। सूची में न हो तो “नया आपूर्तिकर्ता” दबाएँ।',
          '“आपूर्तिकर्ता का बिल नं.” लिखें और बिल की तारीख व “आपूर्ति का स्थान” जाँचें।',
          '“मात्रा”, “दर”, “छूट” और GST के साथ आइटम जोड़ें। कुल में क्रेडिट और लागत दिखती है।',
          '“ड्राफ़्ट सहेजें” दबाएँ, या बही में चढ़ाने के लिए “सहेजें और पोस्ट करें”।',
        ],
        tips: ['“पोस्ट करें” करने पर बही में एंट्री होती है और स्टॉक अंदर आता है।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.purchases.orders',
    category: 'purchases',
    route: '/purchase/orders',
    allOf: VIEW,
    featureGate: 'purchase_orders',
    related: ['web.purchases.order.create', 'web.purchases.bills'],
    en: {
      title: 'Purchase orders',
      description: 'Orders you have placed with suppliers. Bill them when the goods arrive.',
      synonyms: ['PO list', 'orders to suppliers', 'supplier orders', 'vendor orders', 'purchase order list', 'bill from orders'],
      guide: {
        steps: [
          'Open Purchases from the left menu, then the Orders tab.',
          'Search or filter to find an order.',
          'Open a draft and choose Issue to give it a number.',
          'When goods arrive, choose Create bill on the order, or Bill from orders on the Bills tab to cover several orders of one supplier.',
          'Choose Close order when nothing more is expected.',
        ],
        tips: ['A closed order cannot be billed until reopened.', 'Orders with different places of supply cannot be billed together.'],
      },
    },
    hi: {
      title: 'खरीद ऑर्डर',
      description: 'सप्लायरों को दिए ऑर्डर। माल आने पर उनका बिल बनाएँ।',
      synonyms: ['खरीद ऑर्डर', 'सप्लायर ऑर्डर', 'purchase order list', 'PO list', 'kharid order'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “खरीद” खोलें, फिर “ऑर्डर” टैब।',
          'ऑर्डर खोजने के लिए सर्च या फ़िल्टर इस्तेमाल करें।',
          'ड्राफ़्ट खोलकर “जारी करें” दबाएँ ताकि नंबर मिले।',
          'माल आने पर ऑर्डर पर “बिल बनाएँ” दबाएँ, या एक सप्लायर के कई ऑर्डर के लिए “बिल” टैब पर “ऑर्डर से बिल”।',
          'आगे कुछ न आना हो तो “ऑर्डर बंद करें” दबाएँ।',
        ],
        tips: ['“बंद” ऑर्डर का बिल बनाने से पहले उसे “फिर से खोलें” चुनें।'],
      },
    },
  }),
  webEntry({
    id: 'web.purchases.order.create',
    kind: 'action',
    category: 'purchases',
    route: '/purchase/orders/new',
    allOf: CREATE,
    featureGate: 'purchase_orders',
    related: ['web.purchases.orders'],
    en: {
      title: 'New purchase order',
      description: 'Order goods from a supplier and note the date you expect them.',
      synonyms: ['create purchase order', 'place order with supplier', 'raise PO', 'make purchase order', 'order from vendor'],
      guide: {
        steps: [
          'Choose New purchase order on the Orders tab.',
          'Pick the Supplier and check the order date and Place of supply.',
          'Set the date you expect the goods.',
          'Add items with their quantities and rates.',
          'Choose Save draft, or Save and issue to give it a number.',
        ],
        tips: ['An order does not post to the books.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया खरीद ऑर्डर',
      description: 'सप्लायर से माल मँगाएँ और उसके आने की अपेक्षित तारीख लिखें।',
      synonyms: ['खरीद ऑर्डर बनाओ', 'नया पीओ', 'purchase order banao', 'PO banao', 'supplier ko order bhejo'],
      guide: {
        steps: [
          '“ऑर्डर” टैब पर “नया खरीद ऑर्डर” दबाएँ।',
          '“आपूर्तिकर्ता” चुनें और ऑर्डर की तारीख व “आपूर्ति का स्थान” जाँचें।',
          'माल आने की अपेक्षित तारीख डालें।',
          'मात्रा और दर के साथ आइटम जोड़ें।',
          '“ड्राफ़्ट सहेजें” दबाएँ, या नंबर देने के लिए “सहेजें और जारी करें”।',
        ],
        tips: ['ऑर्डर बही में नहीं चढ़ता।'],
      },
    },
  }),
  webEntry({
    id: 'web.purchases.debitNotes',
    category: 'purchases',
    route: '/purchase/debit-notes',
    allOf: VIEW,
    related: ['web.purchases.bills'],
    en: {
      title: 'Debit notes',
      description: 'Returns to suppliers and value adjustments raised against purchase bills.',
      synonyms: ['purchase return', 'return to supplier', 'debit memo', 'purchase return list', 'supplier discount received', 'create debit note', 'kasar on purchase', 'discount received', 'paid supplier less', 'short paid bill'],
      guide: {
        steps: [
          'Open Purchases from the left menu, then the Debit notes tab to see existing ones.',
          'To make a new one, open a posted bill from the Bills tab.',
          'Choose Create debit note and pick Goods return or Value adjustment.',
          'Set the return quantity or taxable amount for each line and add a Reason.',
          'Choose Save draft, then post it, or submit it if review is on.',
        ],
        tips: ['There is no New button here: a debit note always starts from a bill.', 'A goods return sends stock back out when posted.', 'Short payment: open the bill, then choose Settle balance.'],
      },
    },
    hi: {
      title: 'डेबिट नोट',
      description: 'सप्लायर को माल-वापसी और खरीद बिलों के विरुद्ध मूल्य समायोजन।',
      synonyms: ['डेबिट नोट', 'खरीद वापसी', 'purchase return', 'debit note banao', 'supplier ko maal wapas', 'kasar kata', 'कम दिया'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “खरीद” खोलें, फिर मौजूदा देखने के लिए “डेबिट नोट” टैब।',
          'नया बनाने के लिए “बिल” टैब से कोई पोस्ट हुआ बिल खोलें।',
          '“डेबिट नोट बनाएँ” दबाएँ और “माल वापसी” या “मूल्य समायोजन” चुनें।',
          'हर लाइन की वापसी मात्रा या “कर योग्य” रकम भरें और “कारण” लिखें।',
          '“ड्राफ़्ट सहेजें” दबाएँ, फिर “पोस्ट करें” चुनें, या समीक्षा चालू हो तो “जमा करें” चुनें।',
        ],
        tips: ['यहाँ “नया” बटन नहीं है: डेबिट नोट हमेशा बिल से शुरू होता है।', 'कम भुगतान: बिल खोलकर “बैलेंस सेटल करें” दबाएँ।'],
      },
    },
  }),
];
