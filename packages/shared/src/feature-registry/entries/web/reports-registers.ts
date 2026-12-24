import { webEntry } from './define.js';
import type { FeatureEntry, FeatureGuide } from '../../types.js';

const RV = ['reports.view'];

interface Lang {
  title: string;
  description: string;
  synonyms: string[];
  guide: FeatureGuide;
}

interface Row {
  key: string;
  route: string;
  module: 'sales' | 'purchase' | 'expenses';
  related?: string[];
  en: Lang;
  hi: Lang;
}

const EXPORT_EN = 'Use Export for Excel or PDF after you confirm, or Print.';
const EXPORT_HI = 'पुष्टि के बाद Excel या PDF के लिए “एक्सपोर्ट”, या “प्रिंट” दबाएँ।';

/** T-1723: the sales, purchase and expense registers. Each was a planned report entry before its page existed. */
const ROWS: Row[] = [
  {
    key: 'sales_register', route: '/reports/sales-register', module: 'sales', related: ['web.sales.invoices', 'web.reports.sales_returns_register', 'web.reports.customer_summary'],
    en: {
      title: 'Sales register',
      description: 'Every posted sales invoice of a period with taxable value, CGST, SGST, IGST, cess and total.',
      synonyms: ['sales report', 'sales register', 'sales book', 'monthly sales', 'sales summary report', 'invoice register', 'sales invoice list report', 'gst sales report'],
      guide: {
        steps: [
          'Open Reports, then Sales register. It opens on this financial year.',
          'Change the period (up to 366 days) or pick a customer.',
          'Choose Group by Month or Customer to see a subtotal for each group.',
          'Turn on Include voided to see cancelled invoices muted. They are left out of the totals.',
          'Click an invoice number to open the invoice. Use Columns to hide tax columns you do not need.',
          EXPORT_EN,
        ],
        tips: ['The Total row covers the whole period, not just the page you are on.', 'Returns are in Sales returns, not here.'],
      },
    },
    hi: {
      title: 'बिक्री रजिस्टर',
      description: 'किसी अवधि के सभी पोस्ट किए बिक्री इनवॉइस, कर योग्य मूल्य, CGST, SGST, IGST, उपकर और कुल के साथ।',
      synonyms: ['बिक्री रिपोर्ट', 'bikri report', 'sales register', 'बिक्री बही', 'इनवॉइस रजिस्टर', 'gst बिक्री रिपोर्ट'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “बिक्री रजिस्टर”। यह इस वित्त वर्ष पर खुलता है।',
          'अवधि बदलें (अधिकतम 366 दिन) या कोई ग्राहक चुनें।',
          'हर समूह का उप-योग देखने के लिए “समूह बनाएँ” में “महीना” या “ग्राहक” चुनें।',
          'रद्द इनवॉइस हल्के रंग में देखने के लिए “रद्द वाउचर शामिल करें” चालू करें। वे कुल में नहीं जुड़ते।',
          'इनवॉइस खोलने के लिए उसका नंबर दबाएँ। गैर-ज़रूरी कर कॉलम छिपाने के लिए “कॉलम” दबाएँ।',
          EXPORT_HI,
        ],
        tips: ['कुल की पंक्ति पूरी अवधि का हिसाब है, सिर्फ इस पेज का नहीं।', 'वापसी यहाँ नहीं, बिक्री वापसी रजिस्टर में है।'],
      },
    },
  },
  {
    key: 'sales_returns_register', route: '/reports/sales-returns', module: 'sales', related: ['web.sales.creditNotes', 'web.reports.sales_register'],
    en: {
      title: 'Sales returns register',
      description: 'Credit notes of a period, each with the invoice it reverses and the tax it carries.',
      synonyms: ['sales return report', 'credit note register', 'credit note report', 'sale return register', 'customer return report'],
      guide: {
        steps: [
          'Open Reports, then Sales returns register.',
          'Pick a period. Filter by customer or by type, Return or Adjustment.',
          'Read the Original invoice column to see which invoice each credit note reverses.',
          'Click a credit note number or an original invoice number to open it.',
          EXPORT_EN,
        ],
        tips: ['Turn on Include voided to see cancelled credit notes. They are left out of the totals.'],
      },
    },
    hi: {
      title: 'बिक्री वापसी रजिस्टर',
      description: 'किसी अवधि के क्रेडिट नोट, हर एक के साथ वह इनवॉइस जिसे वह उलटता है और उसका कर।',
      synonyms: ['बिक्री वापसी रिपोर्ट', 'sales return report', 'क्रेडिट नोट रजिस्टर', 'माल वापसी बिक्री', 'bikri wapsi'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “बिक्री वापसी रजिस्टर”।',
          'अवधि चुनें। ग्राहक या प्रकार (“लौटाएँ” या “समायोजन”) से फ़िल्टर करें।',
          '“मूल इनवॉइस” कॉलम में देखें कि हर क्रेडिट नोट किस इनवॉइस को उलटता है।',
          'क्रेडिट नोट या मूल इनवॉइस खोलने के लिए उसका नंबर दबाएँ।',
          EXPORT_HI,
        ],
        tips: ['रद्द क्रेडिट नोट देखने के लिए “रद्द वाउचर शामिल करें” चालू करें। वे कुल में नहीं जुड़ते।'],
      },
    },
  },
  {
    key: 'item_wise_sales', route: '/reports/item-wise-sales', module: 'sales', related: ['web.inventory.items', 'web.reports.sales_register'],
    en: {
      title: 'Item-wise sales',
      description: 'Quantity and value sold for each item over a period, less returns.',
      synonyms: ['product wise sales', 'item sales report', 'item wise sales', 'sales by product', 'best selling items', 'product sales report', 'sales by item'],
      guide: {
        steps: [
          'Open Reports, then Item-wise sales.',
          'Pick a period, and a customer if you want one customer only.',
          'Sort by Net value to see best sellers first, or by Name.',
          'Read sold, returned and net quantity and value for each item.',
          'Click an item name to open its stock ledger.',
        ],
        tips: ['Cost and margin are not shown on this report.'],
      },
    },
    hi: {
      title: 'आइटम-वार बिक्री',
      description: 'किसी अवधि में हर आइटम की बिकी मात्रा और मूल्य, वापसी घटाकर।',
      synonyms: ['आइटम वार बिक्री', 'maal wise bikri', 'item wise sales', 'प्रोडक्ट वार बिक्री', 'सबसे ज़्यादा बिकने वाला माल'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “आइटम-वार बिक्री”।',
          'अवधि चुनें, और सिर्फ एक ग्राहक देखना हो तो ग्राहक चुनें।',
          'सबसे ज़्यादा बिकने वाले पहले देखने के लिए “शुद्ध मूल्य” से क्रम लगाएँ, या “नाम” से।',
          'हर आइटम की बिकी, लौटी और शुद्ध मात्रा व मूल्य पढ़ें।',
          'स्टॉक लेजर खोलने के लिए आइटम का नाम दबाएँ।',
        ],
        tips: ['इस रिपोर्ट में लागत और मार्जिन नहीं दिखते।'],
      },
    },
  },
  {
    key: 'customer_summary', route: '/reports/customer-summary', module: 'sales', related: ['web.sales.customers', 'web.reports.sales_register'],
    en: {
      title: 'Customer summary',
      description: 'Invoiced, returned and net sales for each customer over a period.',
      synonyms: ['customer summary', 'customer wise sales', 'sales by customer', 'top customers', 'customer sales report', 'party wise sales'],
      guide: {
        steps: [
          'Open Reports, then Customer summary.',
          'Pick a period.',
          'Sort by Net amount to see your biggest customers first, or by Name.',
          'Read invoices, taxable value, tax, returns and net sales for each customer.',
          EXPORT_EN,
        ],
        tips: ['Money received from customers is in Receivables, not here.'],
      },
    },
    hi: {
      title: 'ग्राहक सारांश',
      description: 'किसी अवधि में हर ग्राहक की इनवॉइस, वापसी और शुद्ध बिक्री।',
      synonyms: ['ग्राहक सारांश', 'customer wise bikri', 'customer summary', 'ग्राहक वार बिक्री', 'सबसे बड़े ग्राहक'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “ग्राहक सारांश”।',
          'अवधि चुनें।',
          'सबसे बड़े ग्राहक पहले देखने के लिए “शुद्ध राशि” से क्रम लगाएँ, या “नाम” से।',
          'हर ग्राहक के इनवॉइस, कर योग्य मूल्य, कर, वापसी और शुद्ध बिक्री पढ़ें।',
          EXPORT_HI,
        ],
        tips: ['ग्राहकों से मिली रकम यहाँ नहीं, “प्राप्य” में है।'],
      },
    },
  },
  {
    key: 'agent_summary', route: '/reports/agent-summary', module: 'sales', related: ['web.sales.agents', 'web.reports.agent_sales'],
    en: {
      title: 'Agent summary',
      description: 'Sales, returns and commission for each agent over a period.',
      synonyms: ['agent wise sales', 'sales by agent', 'broker report', 'commission report', 'brokerage report', 'salesman report'],
      guide: {
        steps: ['Open Reports, then Agent summary.', 'Pick a period.', 'Read sales, returns, net sales and commission for each agent.', 'Choose an agent to see each bill.', EXPORT_EN],
        tips: ['Amounts are before GST. Sales without an agent are shown in one row.'],
      },
    },
    hi: {
      title: 'एजेंट सारांश',
      description: 'किसी अवधि में हर एजेंट की बिक्री, वापसी और कमीशन।',
      synonyms: ['एजेंट सारांश', 'agent wise bikri', 'dalali report', 'कमीशन रिपोर्ट', 'दलाली रिपोर्ट'],
      guide: {
        steps: ['रिपोर्ट खोलें, फिर एजेंट सारांश।', 'अवधि चुनें।', 'हर एजेंट की बिक्री, वापसी, शुद्ध बिक्री और कमीशन पढ़ें।', 'हर बिल देखने के लिए एजेंट चुनें।', EXPORT_HI],
        tips: ['रकम GST से पहले की है।'],
      },
    },
  },
  {
    key: 'agent_sales', route: '/reports/agent-sales', module: 'sales', related: ['web.sales.agents', 'web.reports.agent_summary'],
    en: {
      title: 'Agent sales',
      description: 'Every bill an agent brought, and the commission on each.',
      synonyms: ['agent bill wise report', 'bills by agent', 'broker bills', 'commission by bill', 'agent statement'],
      guide: {
        steps: ['Open Reports, then Agent sales.', 'Pick a period and an agent.', 'Read the amount before GST, the rate and the commission on each bill.', 'Choose a number to open the bill.', EXPORT_EN],
        tips: ['A return is shown as a minus amount and lowers the commission.'],
      },
    },
    hi: {
      title: 'एजेंट की बिक्री',
      description: 'एजेंट का लाया हर बिल और उस पर कमीशन।',
      synonyms: ['एजेंट के बिल', 'agent ke bill', 'bill wise dalali', 'बिल वार कमीशन'],
      guide: {
        steps: ['रिपोर्ट खोलें, फिर एजेंट की बिक्री।', 'अवधि और एजेंट चुनें।', 'हर बिल की GST से पहले की रकम, दर और कमीशन पढ़ें।', 'बिल खोलने के लिए नंबर चुनें।', EXPORT_HI],
        tips: ['वापसी घटाव में दिखती है और कमीशन घटाती है।'],
      },
    },
  },
  {
    key: 'quotation_register', route: '/reports/quotation-register', module: 'sales', related: ['web.sales.quotations', 'web.sales.invoices'],
    en: {
      title: 'Quotation register',
      description: 'Issued quotations of a period with outcome, expiry and the order or invoice each became.',
      synonyms: ['quotation report', 'quotation register', 'estimate register', 'quote report', 'quotes list report', 'proforma register'],
      guide: {
        steps: [
          'Open Reports, then Quotation register.',
          'Pick a period. Filter by customer or by outcome: Open, Accepted or Declined.',
          'Look for the Expired tag on open quotations past their valid-until date.',
          'Read Converted to to see the order or invoice a quotation became, and click it to open it.',
        ],
        tips: ['Only issued quotations are listed. Drafts are not.'],
      },
    },
    hi: {
      title: 'कोटेशन रजिस्टर',
      description: 'किसी अवधि के जारी कोटेशन, नतीजे, समाप्ति और उनसे बने ऑर्डर या इनवॉइस के साथ।',
      synonyms: ['कोटेशन रिपोर्ट', 'quotation register', 'अनुमान रजिस्टर', 'quote report', 'कोटेशन रिपोर्ट सूची'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “कोटेशन रजिस्टर”।',
          'अवधि चुनें। ग्राहक या नतीजे (“खुला”, “स्वीकृत”, “अस्वीकृत”) से फ़िल्टर करें।',
          'मान्य तारीख निकल चुके खुले कोटेशन पर “समय सीमा खत्म” टैग देखें।',
          '“में बदला गया” में देखें कि कोटेशन से कौन सा ऑर्डर या इनवॉइस बना, और खोलने के लिए उसे दबाएँ।',
        ],
        tips: ['केवल जारी कोटेशन दिखते हैं, ड्राफ़्ट नहीं।'],
      },
    },
  },
  {
    key: 'purchase_register', route: '/reports/purchase-register', module: 'purchase', related: ['web.purchases.bills', 'web.reports.purchase_returns_register', 'web.reports.supplier_summary'],
    en: {
      title: 'Purchase register',
      description: 'Every posted purchase bill of a period with GST split, reverse charge and input tax credit.',
      synonyms: ['purchase report', 'purchase register', 'purchase book', 'monthly purchases', 'bill register', 'gst purchase report', 'input tax register', 'itc register'],
      guide: {
        steps: [
          'Open Reports, then Purchase register. It opens on this financial year.',
          'Change the period (up to 366 days) or pick a supplier.',
          'Choose Group by Month or Supplier to see a subtotal for each group.',
          'Read the RCM tax and ITC columns for reverse charge and input credit.',
          'Click a bill number to open the bill. Use Columns to hide tax columns you do not need.',
          EXPORT_EN,
        ],
        tips: ['Your choice of hidden columns is remembered on this browser.', 'Turn on Include voided to see cancelled bills. They are left out of the totals.'],
      },
    },
    hi: {
      title: 'खरीद रजिस्टर',
      description: 'किसी अवधि के सभी पोस्ट किए खरीद बिल, GST बँटवारे, रिवर्स चार्ज और इनपुट टैक्स क्रेडिट के साथ।',
      synonyms: ['खरीद रिपोर्ट', 'kharid report', 'purchase register', 'खरीद बही', 'बिल रजिस्टर', 'itc रजिस्टर'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “खरीद रजिस्टर”। यह इस वित्त वर्ष पर खुलता है।',
          'अवधि बदलें (अधिकतम 366 दिन) या कोई सप्लायर चुनें।',
          'हर समूह का उप-योग देखने के लिए “समूह बनाएँ” में “महीना” या “आपूर्तिकर्ता” चुनें।',
          'रिवर्स चार्ज और इनपुट क्रेडिट के लिए “RCM कर” और ITC कॉलम पढ़ें।',
          'बिल खोलने के लिए उसका नंबर दबाएँ। गैर-ज़रूरी कर कॉलम छिपाने के लिए “कॉलम” दबाएँ।',
          EXPORT_HI,
        ],
        tips: ['छिपाए कॉलम की आपकी पसंद इस ब्राउज़र में याद रहती है।', 'रद्द बिल देखने के लिए “रद्द वाउचर शामिल करें” चालू करें। वे कुल में नहीं जुड़ते।'],
      },
    },
  },
  {
    key: 'purchase_returns_register', route: '/reports/purchase-returns', module: 'purchase', related: ['web.purchases.debitNotes', 'web.reports.purchase_register'],
    en: {
      title: 'Purchase returns register',
      description: 'Debit notes of a period, each with the bill it reverses and the input credit reversed.',
      synonyms: ['purchase return report', 'debit note register', 'debit note report', 'supplier return report', 'purchase return register'],
      guide: {
        steps: [
          'Open Reports, then Purchase returns register.',
          'Pick a period. Filter by supplier or by type, Return or Adjustment.',
          'Read the Original bill column to see which bill each debit note reverses.',
          'Read ITC reversed for the input credit each note carries.',
          'Click a debit note number or an original bill number to open it.',
          EXPORT_EN,
        ],
        tips: ['Turn on Include voided to see cancelled debit notes. They are left out of the totals.'],
      },
    },
    hi: {
      title: 'खरीद वापसी रजिस्टर',
      description: 'किसी अवधि के डेबिट नोट, हर एक के साथ वह बिल जिसे वह उलटता है और उलटा गया इनपुट क्रेडिट।',
      synonyms: ['खरीद वापसी रिपोर्ट', 'purchase return report', 'डेबिट नोट रजिस्टर', 'सप्लायर को माल वापसी', 'kharid wapsi'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “खरीद वापसी रजिस्टर”।',
          'अवधि चुनें। सप्लायर या प्रकार (“लौटाएँ” या “समायोजन”) से फ़िल्टर करें।',
          '“मूल बिल” कॉलम में देखें कि हर डेबिट नोट किस बिल को उलटता है।',
          'हर नोट के इनपुट क्रेडिट के लिए “ITC उलटा गया” पढ़ें।',
          'डेबिट नोट या मूल बिल खोलने के लिए उसका नंबर दबाएँ।',
          EXPORT_HI,
        ],
        tips: ['रद्द डेबिट नोट देखने के लिए “रद्द वाउचर शामिल करें” चालू करें। वे कुल में नहीं जुड़ते।'],
      },
    },
  },
  {
    key: 'item_wise_purchases', route: '/reports/item-wise-purchases', module: 'purchase', related: ['web.inventory.items', 'web.reports.purchase_register'],
    en: {
      title: 'Item-wise purchases',
      description: 'Quantity and value bought for each item over a period, less returns, with the average rate.',
      synonyms: ['product wise purchases', 'item purchase report', 'item wise purchases', 'purchases by product', 'purchases by item', 'product purchase report'],
      guide: {
        steps: [
          'Open Reports, then Item-wise purchases.',
          'Pick a period, and a supplier if you want one supplier only.',
          'Sort by Net value or by Name.',
          'Read bought, returned and net quantity and value, and the average rate.',
          'Click an item name to open its stock ledger.',
        ],
        tips: ['Average rate is net value divided by net quantity. It is not your stock costing method.'],
      },
    },
    hi: {
      title: 'आइटम-वार खरीद',
      description: 'किसी अवधि में हर आइटम की खरीदी मात्रा और मूल्य, वापसी घटाकर, औसत दर के साथ।',
      synonyms: ['आइटम वार खरीद', 'maal wise kharid', 'item wise purchase', 'प्रोडक्ट वार खरीद'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “आइटम-वार खरीद”।',
          'अवधि चुनें, और सिर्फ एक सप्लायर देखना हो तो सप्लायर चुनें।',
          '“शुद्ध मूल्य” या “नाम” से क्रम लगाएँ।',
          'हर आइटम की खरीदी, लौटी और शुद्ध मात्रा व मूल्य, और औसत दर पढ़ें।',
          'स्टॉक लेजर खोलने के लिए आइटम का नाम दबाएँ।',
        ],
        tips: ['औसत दर यानी शुद्ध मूल्य को शुद्ध मात्रा से भाग देना। यह आपकी स्टॉक लागत विधि नहीं है।'],
      },
    },
  },
  {
    key: 'supplier_summary', route: '/reports/supplier-summary', module: 'purchase', related: ['web.purchases.suppliers', 'web.reports.purchase_register'],
    en: {
      title: 'Supplier summary',
      description: 'Billed, returned and net purchases with input credit for each supplier over a period.',
      synonyms: ['supplier summary', 'supplier wise purchases', 'purchases by supplier', 'top suppliers', 'vendor summary', 'vendor wise purchases', 'party wise purchases'],
      guide: {
        steps: [
          'Open Reports, then Supplier summary.',
          'Pick a period.',
          'Sort by Net amount to see the suppliers you buy most from, or by Name.',
          'Read bills, taxable value, tax, ITC, returns and net purchases for each supplier.',
          EXPORT_EN,
        ],
        tips: ['Payments made to suppliers are in Payables, not here.'],
      },
    },
    hi: {
      title: 'सप्लायर सारांश',
      description: 'किसी अवधि में हर सप्लायर की बिल राशि, वापसी और शुद्ध खरीद, इनपुट क्रेडिट के साथ।',
      synonyms: ['सप्लायर सारांश', 'supplier wise kharid', 'supplier summary', 'सप्लायर वार खरीद', 'vendor summary'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “आपूर्तिकर्ता सारांश”।',
          'अवधि चुनें।',
          'जिन सप्लायरों से सबसे ज़्यादा खरीदते हैं उन्हें पहले देखने के लिए “शुद्ध राशि” से क्रम लगाएँ, या “नाम” से।',
          'हर सप्लायर के बिल, कर योग्य मूल्य, कर, ITC, वापसी और शुद्ध खरीद पढ़ें।',
          EXPORT_HI,
        ],
        tips: ['सप्लायरों को किया भुगतान यहाँ नहीं, “देय” में है।'],
      },
    },
  },
  {
    key: 'expense_register', route: '/reports/expense-register', module: 'expenses', related: ['web.expenses.list', 'web.reports.expense_category_summary'],
    en: {
      title: 'Expense report',
      description: 'Every posted expense of a period with category, GST split, input credit and payment mode.',
      synonyms: ['all expenses report', 'kharcha report', 'expenses summary report', 'expense book', 'expense report register', 'expense list report'],
      guide: {
        steps: [
          'Open Reports, then Expense register. It opens on this financial year.',
          'Change the period (up to 366 days), or filter by category or payment: Paid or Payable.',
          'Choose Group by Month for month subtotals, or Category for a subtotal panel above the rows.',
          'Turn on Include voided to see cancelled expenses muted. They are left out of the totals.',
          'Click an expense number to open it. Use Columns to hide tax columns you do not need.',
          EXPORT_EN,
        ],
        tips: ['An expense with several categories lists the first three and shows how many more.'],
      },
    },
    hi: {
      title: 'खर्च रजिस्टर',
      description: 'किसी अवधि के सभी पोस्ट किए खर्चे, श्रेणी, GST बँटवारे, इनपुट क्रेडिट और भुगतान तरीके के साथ।',
      synonyms: ['खर्च रिपोर्ट', 'kharcha report', 'खर्च बही', 'kharcha register', 'खर्च सूची रिपोर्ट'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “खर्च रजिस्टर”। यह इस वित्त वर्ष पर खुलता है।',
          'अवधि बदलें (अधिकतम 366 दिन), या श्रेणी या भुगतान (“चुकाया” या “देय”) से फ़िल्टर करें।',
          'महीने के उप-योग के लिए “समूह बनाएँ” में “महीना” चुनें, या पंक्तियों के ऊपर उप-योग पैनल के लिए “श्रेणी”।',
          'रद्द खर्चे हल्के रंग में देखने के लिए “रद्द वाउचर शामिल करें” चालू करें। वे कुल में नहीं जुड़ते।',
          'खर्च खोलने के लिए उसका नंबर दबाएँ। गैर-ज़रूरी कर कॉलम छिपाने के लिए “कॉलम” दबाएँ।',
          EXPORT_HI,
        ],
        tips: ['कई श्रेणियों वाला खर्च पहली तीन श्रेणियाँ दिखाता है और बाकी की गिनती बताता है।'],
      },
    },
  },
  {
    key: 'expense_category_summary', route: '/reports/expense-category-summary', module: 'expenses', related: ['web.expenses.categories', 'web.reports.expense_register'],
    en: {
      title: 'Expense category summary',
      description: 'Total spent under each expense category over a period, with an optional column for each month.',
      synonyms: ['expense category summary', 'category wise expenses', 'expenses by category', 'expense head summary', 'category wise kharcha', 'monthly expenses by category'],
      guide: {
        steps: [
          'Open Reports, then Expense category summary.',
          'Pick a period.',
          'Choose Columns Monthly to see one column for each month. The months add up to the total.',
          'Sort by Total to see the biggest spend first, or by Name.',
          EXPORT_EN,
        ],
        tips: ['Round off is left out, so the total can differ slightly from the Expense register total.'],
      },
    },
    hi: {
      title: 'खर्च श्रेणी सारांश',
      description: 'किसी अवधि में हर खर्च श्रेणी का कुल खर्च, चाहें तो हर महीने के कॉलम के साथ।',
      synonyms: ['खर्च श्रेणी सारांश', 'category wise kharcha', 'expense category summary', 'श्रेणी वार खर्च', 'खर्च का मद वार सारांश'],
      guide: {
        steps: [
          '“रिपोर्ट” खोलें, फिर “खर्च श्रेणी सारांश”।',
          'अवधि चुनें।',
          'हर महीने का एक कॉलम देखने के लिए “कॉलम” में “मासिक” चुनें। महीने जुड़कर कुल बनते हैं।',
          'सबसे बड़ा खर्च पहले देखने के लिए “कुल” से क्रम लगाएँ, या “नाम” से।',
          EXPORT_HI,
        ],
        tips: ['राउंड ऑफ शामिल नहीं है, इसलिए कुल “खर्च रजिस्टर” के कुल से थोड़ा अलग हो सकता है।'],
      },
    },
  },
];

export const reportsRegistersEntries: FeatureEntry[] = ROWS.map((r) => ({
  ...webEntry({
    id: `web.reports.${r.key}`,
    category: 'reports',
    route: r.route,
    allOf: [...RV, r.module === 'purchase' ? 'purchase.view' : r.module === 'expenses' ? 'expenses.view' : 'sales.view'],
    ...(r.related ? { related: r.related } : {}),
    en: r.en,
    hi: r.hi,
  }),
  kind: 'report' as const,
  reportKey: r.key,
}));
