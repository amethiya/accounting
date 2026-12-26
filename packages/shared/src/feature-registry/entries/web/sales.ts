import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const VIEW = ['sales.view'];
const CREATE = ['sales.view', 'sales.create'];
const REVIEW_TIP_EN = 'If your company sends documents for review, Post becomes Submit for review.';
const REVIEW_TIP_HI = 'अगर आपकी कंपनी में समीक्षा चालू है तो “पोस्ट करें” की जगह “समीक्षा के लिए जमा करें” दिखता है।';

export const salesEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.sales.invoices',
    category: 'sales',
    route: '/sales/invoices',
    allOf: VIEW,
    related: ['web.sales.invoice.create', 'web.sales.creditNotes', 'web.banking.receipts', 'web.sales.customers', 'web.reports.receivables'],
    en: {
      title: 'Sales invoices',
      description: 'All tax invoices raised to your customers, with status, dues and totals.',
      synonyms: ['invoices', 'tax invoice', 'sales bills', 'sales voucher', 'bills to customers', 'invoice list', 'sales register list', 'customer invoices', 'share invoice', 'whatsapp invoice', 'send invoice on whatsapp', 'email invoice', 'packing list', 'packing slip', 'box list', 'carton list', 'export packing list'],
      guide: {
        steps: [
          'Open Sales from the left menu. Invoices is the first tab.',
          'Search by number or customer, or filter by status, review state, customer and dates.',
          'Turn on Overdue to see invoices past their due date.',
          'Open an invoice to view, copy, edit a draft, post it or cancel it.',
          'On an invoice, choose Share to send it on WhatsApp or by email, or to copy a link.',
          'Choose New invoice to raise another one.',
        ],
        tips: ['A posted invoice cannot be edited. Cancel it or raise a credit note.', 'The Page total row sums only what is shown on this page.', 'For transport or export, open a posted invoice and choose Packing list to write down the boxes and print the list.'],
      },
    },
    hi: {
      title: 'बिक्री इनवॉइस',
      description: 'ग्राहकों को बनाए सभी टैक्स इनवॉइस, स्थिति, बकाया और कुल रकम के साथ।',
      synonyms: ['बिक्री बिल', 'बीजक', 'बिक्री इनवॉइस', 'bikri bill', 'sales bill', 'invoice list', 'share invoice', 'whatsapp par bill bhejo', 'इनवॉइस भेजें', 'पैकिंग लिस्ट', 'packing list'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बिक्री” खोलें। “इनवॉइस” पहला टैब है।',
          'नंबर या ग्राहक से खोजें, या स्थिति, ग्राहक और तारीख से फ़िल्टर करें।',
          '“देय तिथि निकल गई” चालू करके देय तारीख निकल चुके इनवॉइस देखें।',
          'इनवॉइस खोलकर देखें, कॉपी करें, ड्राफ़्ट बदलें, “पोस्ट करें” चुनें या रद्द करें।',
          'इनवॉइस पर शेयर करें दबाकर उसे WhatsApp या ईमेल से भेजें, या लिंक कॉपी करें।',
          'नया इनवॉइस बनाने के लिए “नया इनवॉइस” दबाएँ।',
        ],
        tips: ['पोस्ट हुआ इनवॉइस बदला नहीं जा सकता। उसे रद्द करें या क्रेडिट नोट बनाएँ।', 'ढुलाई या निर्यात के लिए पोस्ट हुआ इनवॉइस खोलें और पैकिंग लिस्ट दबाएँ।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.invoice.create',
    kind: 'action',
    category: 'sales',
    route: '/sales/invoices/new',
    allOf: CREATE,
    suggested: true,
    related: ['web.sales.invoices', 'web.banking.receipts'],
    en: {
      title: 'New invoice',
      description: 'Raise a GST invoice: pick the customer, add items and see GST and the total update.',
      synonyms: ['raise invoice', 'create invoice', 'make invoice', 'make bill', 'new sales bill', 'create tax invoice', 'new sales voucher', 'bill banao', 'TCS on invoice', 'collect TCS on bill'],
      guide: {
        steps: [
          'Choose New invoice on the Invoices tab, or Create then New invoice on Home.',
          'Pick the Customer. Use New customer if they are not listed.',
          'Check the invoice date, due date and Place of supply. The note tells you whether IGST or CGST and SGST applies.',
          'In the lines, pick an Item, then enter Qty, Rate, Discount and GST. Enter on the last field adds a line.',
          'Choose Save draft to keep working, or Save and post to enter it in the books.',
        ],
        tips: ['Ctrl or Cmd with Enter saves the draft. Press ? for all keys.', 'Posting enters the books and moves stock and a posted invoice cannot be edited.', 'Selling scrap or other goods that carry TCS? Open More details and choose it under Tax collected at source. It is added to the bill and to your TCS list.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया इनवॉइस',
      description: 'GST इनवॉइस बनाएँ: ग्राहक चुनें, आइटम जोड़ें और GST व कुल रकम अपने आप देखें।',
      synonyms: ['इनवॉइस बनाओ', 'नया बिल बनाओ', 'bill banao', 'invoice banao', 'naya bikri bill', 'sales bill banao', 'इनवॉइस पर TCS', 'bill par TCS'],
      guide: {
        steps: [
          '“इनवॉइस” टैब पर “नया इनवॉइस” दबाएँ, या “होम” पर “बनाएँ” में “नया इनवॉइस” चुनें।',
          '“ग्राहक” चुनें। सूची में न हो तो “नया ग्राहक” दबाएँ।',
          'इनवॉइस की तारीख, देय तारीख और “आपूर्ति का स्थान” जाँचें। नोट बताता है कि IGST लगेगा या CGST और SGST।',
          'लाइनों में “आइटम” चुनें, फिर “मात्रा”, “दर”, “छूट” और GST भरें। आख़िरी खाने पर Enter नई लाइन जोड़ता है।',
          'काम जारी रखने के लिए “ड्राफ़्ट सहेजें”, या बही में चढ़ाने के लिए “सहेजें और पोस्ट करें” दबाएँ।',
        ],
        tips: ['Ctrl या Cmd के साथ Enter ड्राफ़्ट सेव करता है।', 'स्क्रैप जैसा TCS वाला माल बेच रहे हैं? अतिरिक्त जानकारी खोलें और “स्रोत पर एकत्र कर (TCS)” में चुनें। यह बिल और TCS सूची में जुड़ जाता है।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.sales.quotations',
    category: 'sales',
    route: '/sales/quotations',
    allOf: VIEW,
    featureGate: 'quotations',
    related: ['web.sales.quotation.create', 'web.sales.orders', 'web.sales.proformas'],
    en: {
      title: 'Quotations',
      description: 'Price offers sent to your customers. Convert an accepted one to an order or invoice.',
      synonyms: ['quotation list', 'quotes', 'estimates', 'price offers', 'customer quotes', 'estimate list'],
      guide: {
        steps: [
          'Open Sales from the left menu, then the Quotations tab.',
          'Search or filter to find a quotation.',
          'Open it and choose Issue to give it a number.',
          'Mark it accepted or declined once the customer replies.',
          'Use Convert to sales order or Convert to invoice for an accepted quotation.',
        ],
        tips: ['A declined quotation must be reopened before it can be converted.', 'This tab shows only when Quotations is turned on in Settings, Features.'],
      },
    },
    hi: {
      title: 'कोटेशन',
      description: 'ग्राहकों को भेजे मूल्य प्रस्ताव। स्वीकार हुए को ऑर्डर या इनवॉइस में बदलें।',
      synonyms: ['कोटेशन', 'कोटेशन सूची', 'quotation list', 'estimate', 'quote list', 'bhav ka quote'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बिक्री” खोलें, फिर “कोटेशन” टैब।',
          'कोटेशन खोजने के लिए सर्च या फ़िल्टर इस्तेमाल करें।',
          'उसे खोलकर “जारी करें” दबाएँ ताकि नंबर मिले।',
          'ग्राहक के जवाब पर “स्वीकृत करें” या “अस्वीकृत करें” चुनें।',
          'स्वीकृत कोटेशन के लिए “बिक्री ऑर्डर में बदलें” या “इनवॉइस में बदलें” चुनें।',
        ],
        tips: ['“अस्वीकृत” कोटेशन को बदलने से पहले “फिर से खोलें” करना होगा।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.quotation.create',
    kind: 'action',
    category: 'sales',
    route: '/sales/quotations/new',
    allOf: CREATE,
    featureGate: 'quotations',
    related: ['web.sales.quotations'],
    en: {
      title: 'New quotation',
      description: 'Prepare a price offer for a customer. Valid until is optional.',
      synonyms: ['create quotation', 'make quotation', 'new estimate', 'create quote', 'send quote'],
      guide: {
        steps: [
          'Choose New quotation on the Quotations tab, or Create then New quotation on Home.',
          'Pick the Customer and check the date and Place of supply.',
          'Optionally set Valid until.',
          'Add the items with Qty, Rate, Discount and GST.',
          'Choose Save draft, or Save and issue to give it a number.',
        ],
        tips: ['A quotation never posts to the books or moves stock.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया कोटेशन',
      description: 'ग्राहक के लिए मूल्य प्रस्ताव बनाएँ। “इस तारीख़ तक मान्य” वैकल्पिक है।',
      synonyms: ['कोटेशन बनाओ', 'नया कोटेशन', 'quotation banao', 'estimate banao', 'quote banao'],
      guide: {
        steps: [
          '“कोटेशन” टैब पर “नया कोटेशन” दबाएँ, या “होम” पर “बनाएँ” में “नया कोटेशन” चुनें।',
          '“ग्राहक” चुनें और तारीख व “आपूर्ति का स्थान” जाँचें।',
          'चाहें तो “इस तारीख़ तक मान्य” तय करें।',
          '“मात्रा”, “दर”, “छूट” और GST के साथ आइटम जोड़ें।',
          '“ड्राफ़्ट सहेजें” दबाएँ, या नंबर देने के लिए “सहेजें और जारी करें”।',
        ],
        tips: ['कोटेशन बही में नहीं चढ़ता और स्टॉक नहीं बदलता।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.sales.proformas',
    category: 'sales',
    route: '/sales/proformas',
    allOf: VIEW,
    featureGate: 'proforma_invoices',
    related: ['web.sales.proforma.create', 'web.sales.quotations', 'web.sales.invoices'],
    en: {
      title: 'Proforma invoices',
      description: 'Bills sent before the sale, for approval, advance payment or customs papers.',
      synonyms: ['proforma', 'pro forma', 'proforma list', 'PI', 'advance bill', 'export proforma', 'bill before sale', 'performa invoice', 'packing list for export'],
      guide: {
        steps: [
          'Open Sales from the left menu, then the Proforma invoices tab.',
          'Search or filter to find a proforma invoice.',
          'Open it and choose Issue to give it a number, then print or download it.',
          'For goods, choose Packing list to write down the boxes, sizes and weights.',
          'When the sale happens, choose Create invoice. The items are filled in for you.',
        ],
        tips: ['A proforma invoice is not a tax invoice. It never posts to the books or moves stock.', 'This tab shows only when Proforma invoices is turned on in Settings, Features.'],
      },
    },
    hi: {
      title: 'प्रोफॉर्मा',
      description: 'बिक्री से पहले भेजे गए बिल: मंज़ूरी, अग्रिम भुगतान या कस्टम के काग़ज़ों के लिए।',
      synonyms: ['प्रोफॉर्मा', 'प्रोफॉर्मा इनवॉइस', 'proforma', 'performa bill', 'advance bill', 'bikri se pehle ka bill'],
      guide: {
        steps: [
          'बाएँ मेन्यू से बिक्री खोलें, फिर प्रोफॉर्मा टैब।',
          'प्रोफॉर्मा खोजने के लिए सर्च या फ़िल्टर इस्तेमाल करें।',
          'उसे खोलकर जारी करें ताकि नंबर मिले, फिर प्रिंट या डाउनलोड करें।',
          'बिक्री होने पर इनवॉइस बनाएँ दबाएँ। आइटम अपने आप भर जाते हैं।',
        ],
        tips: ['प्रोफॉर्मा टैक्स इनवॉइस नहीं है। यह बही में नहीं चढ़ता और स्टॉक नहीं बदलता।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.proforma.create',
    kind: 'action',
    category: 'sales',
    route: '/sales/proformas/new',
    allOf: CREATE,
    featureGate: 'proforma_invoices',
    related: ['web.sales.proformas'],
    en: {
      title: 'New proforma invoice',
      description: 'Prepare a bill before the sale, for approval or advance payment.',
      synonyms: ['create proforma', 'make proforma', 'new PI', 'make performa invoice', 'bill for advance'],
      guide: {
        steps: [
          'Choose New proforma invoice on the Proforma invoices tab. You can also start from an issued quotation.',
          'Pick the Customer and check the date and Place of supply.',
          'Optionally set Valid until.',
          'Add the items with Qty, Rate, Discount and GST.',
          'Choose Save draft, or Save and issue to give it a number.',
        ],
        tips: ['It has its own number series, separate from your tax invoices.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया प्रोफॉर्मा',
      description: 'बिक्री से पहले मंज़ूरी या अग्रिम भुगतान के लिए बिल बनाएँ।',
      synonyms: ['प्रोफॉर्मा बनाओ', 'नया प्रोफॉर्मा', 'proforma banao', 'performa invoice banao'],
      guide: {
        steps: [
          'प्रोफॉर्मा टैब पर नया प्रोफॉर्मा दबाएँ। जारी कोटेशन से भी शुरू कर सकते हैं।',
          'ग्राहक चुनें और तारीख व आपूर्ति का स्थान जाँचें।',
          'चाहें तो मान्यता की तारीख तय करें।',
          'मात्रा, दर, छूट और GST के साथ आइटम जोड़ें।',
          'ड्राफ़्ट सहेजें, या नंबर देने के लिए सहेजकर जारी करें।',
        ],
        tips: ['इसकी नंबर श्रृंखला टैक्स इनवॉइस से अलग है।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.sales.agents',
    category: 'sales',
    route: '/sales/agents',
    allOf: VIEW,
    featureGate: 'sales_agents',
    related: ['web.sales.invoice.create', 'web.reports.agent_summary', 'web.reports.agent_sales'],
    en: {
      title: 'Agents and brokers',
      description: 'People who bring you sales, and the commission you usually give them.',
      synonyms: ['agent', 'broker', 'dalal', 'commission agent', 'salesman', 'brokerage', 'sales person', 'referral commission'],
      guide: {
        steps: [
          'Open Sales from the left menu, then the Agents tab.',
          'Choose Add agent and type the name and usual commission.',
          'On an invoice, open More and pick the Agent. The commission fills in and can be changed.',
          'For an invoice already posted, open it and choose Set agent.',
          'Open Agent summary in Reports to see sales and commission for each agent.',
        ],
        tips: ['Commission is for your report. It is not posted to the books or printed on the invoice.', 'This tab shows only when Agents and brokers is turned on in Settings, Features.'],
      },
    },
    hi: {
      title: 'एजेंट और दलाल',
      description: 'जो लोग आपके लिए बिक्री लाते हैं, और उनका सामान्य कमीशन।',
      synonyms: ['एजेंट', 'दलाल', 'कमीशन एजेंट', 'dalal', 'dalali', 'broker', 'salesman'],
      guide: {
        steps: [
          'बाएँ मेन्यू से बिक्री खोलें, फिर एजेंट टैब।',
          'एजेंट जोड़ें दबाएँ, नाम और सामान्य कमीशन लिखें।',
          'इनवॉइस पर एजेंट चुनें। कमीशन भर जाता है और बदला जा सकता है।',
          'पोस्ट हो चुके इनवॉइस को खोलकर एजेंट चुनें दबाएँ।',
          'हर एजेंट की बिक्री और कमीशन देखने के लिए रिपोर्ट में एजेंट सारांश खोलें।',
        ],
        tips: ['कमीशन केवल रिपोर्ट के लिए है। यह बही में दर्ज नहीं होता और इनवॉइस पर नहीं छपता।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.orders',
    category: 'sales',
    route: '/sales/orders',
    allOf: VIEW,
    featureGate: 'sales_orders',
    related: ['web.sales.order.create', 'web.sales.challans'],
    en: {
      title: 'Sales orders',
      description: 'Orders booked from customers. Deliver them later with challans or invoices.',
      synonyms: ['sales order list', 'customer orders', 'booked orders', 'orders from customers', 'order book', 'SO list'],
      guide: {
        steps: [
          'Open Sales from the left menu, then the Orders tab.',
          'Search or filter to find an order.',
          'Open an issued order and choose Create challan or Create invoice, and set how much of each line to carry over.',
          'Choose Close order when nothing more will be delivered.',
        ],
        tips: ['An order cannot be cancelled while challans or invoices made from it are live.', 'A closed order must be reopened before converting.'],
      },
    },
    hi: {
      title: 'बिक्री ऑर्डर',
      description: 'ग्राहकों से बुक किए ऑर्डर। बाद में चालान या इनवॉइस से डिलीवर करें।',
      synonyms: ['बिक्री ऑर्डर', 'ग्राहक ऑर्डर', 'sales order list', 'customer order', 'order book'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बिक्री” खोलें, फिर “ऑर्डर” टैब।',
          'ऑर्डर खोजने के लिए सर्च या फ़िल्टर इस्तेमाल करें।',
          '“जारी” ऑर्डर खोलकर “चालान बनाएँ” या “इनवॉइस बनाएँ” दबाएँ और हर लाइन की मात्रा तय करें।',
          'आगे डिलीवरी न होनी हो तो “ऑर्डर बंद करें” दबाएँ।',
        ],
        tips: ['जब तक उससे बने चालान या इनवॉइस चालू हैं, ऑर्डर रद्द नहीं होता।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.order.create',
    kind: 'action',
    category: 'sales',
    route: '/sales/orders/new',
    allOf: CREATE,
    featureGate: 'sales_orders',
    related: ['web.sales.orders'],
    en: {
      title: 'New sales order',
      description: 'Book what a customer has ordered and deliver it later in parts.',
      synonyms: ['create sales order', 'book order', 'new customer order', 'make sales order', 'enter customer order'],
      guide: {
        steps: [
          'Choose New order on the Orders tab.',
          'Pick the Customer and check the date and Place of supply.',
          'Add the ordered items with Qty, Rate, Discount and GST.',
          'Choose Save draft, or Save and issue to give it a number.',
        ],
        tips: ['An order does not post to the books. Stock moves only with a challan or invoice.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया बिक्री ऑर्डर',
      description: 'ग्राहक ने जो मँगाया है उसे बुक करें और बाद में हिस्सों में डिलीवर करें।',
      synonyms: ['ऑर्डर बुक करो', 'नया ऑर्डर', 'sales order banao', 'order book karo', 'customer order daalo'],
      guide: {
        steps: [
          '“ऑर्डर” टैब पर “नया ऑर्डर” दबाएँ।',
          '“ग्राहक” चुनें और तारीख व “आपूर्ति का स्थान” जाँचें।',
          '“मात्रा”, “दर”, “छूट” और GST के साथ मँगाए आइटम जोड़ें।',
          '“ड्राफ़्ट सहेजें” दबाएँ, या नंबर देने के लिए “सहेजें और जारी करें”।',
        ],
        tips: ['ऑर्डर बही में नहीं चढ़ता। स्टॉक केवल चालान या इनवॉइस से बदलता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.challans',
    category: 'sales',
    route: '/sales/challans',
    allOf: VIEW,
    featureGate: 'delivery_challans',
    related: ['web.sales.challan.create', 'web.sales.invoices'],
    en: {
      title: 'Delivery challans',
      description: 'Records of goods sent out. Turn issued challans into an invoice.',
      synonyms: ['challan list', 'delivery note', 'dispatch note', 'goods sent', 'delivery challan list', 'gate pass'],
      guide: {
        steps: [
          'Open Sales from the left menu, then the Challans tab.',
          'Search or filter to find a challan.',
          'Open a draft and choose Issue to take stock out of the godown.',
          'Choose Create invoice on an issued challan to bill it.',
          'Tick several challans for the same customer and choose Create invoice from 2 challans (the count changes) to bill them together.',
        ],
        tips: ['Issuing takes stock out now; nothing is posted to the books until the invoice.', 'Challans must share customer and place of supply to be invoiced together.'],
      },
    },
    hi: {
      title: 'डिलीवरी चालान',
      description: 'बाहर भेजे माल का रिकॉर्ड। “जारी” चालान को इनवॉइस में बदलें।',
      synonyms: ['डिलीवरी चालान', 'चालान', 'challan list', 'delivery note', 'maal bheja', 'dispatch note'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बिक्री” खोलें, फिर “चालान” टैब।',
          'चालान खोजने के लिए सर्च या फ़िल्टर इस्तेमाल करें।',
          'ड्राफ़्ट खोलकर “जारी करें” दबाएँ ताकि गोदाम से स्टॉक निकले।',
          'बिल बनाने के लिए “जारी” चालान पर “इनवॉइस बनाएँ” दबाएँ।',
          'एक ही ग्राहक के कई चालान चुनकर एक साथ इनवॉइस बना सकते हैं।',
        ],
        tips: ['“जारी करें” करते ही स्टॉक निकलता है; बही में कुछ इनवॉइस पर ही चढ़ता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.challan.create',
    kind: 'action',
    category: 'sales',
    route: '/sales/challans/new',
    allOf: CREATE,
    featureGate: 'delivery_challans',
    related: ['web.sales.challans'],
    en: {
      title: 'New delivery challan',
      description: 'Record goods leaving the godown. Stock reduces when the challan is issued.',
      synonyms: ['create challan', 'make delivery note', 'new dispatch note', 'send goods', 'create delivery challan'],
      guide: {
        steps: [
          'Choose New challan on the Challans tab.',
          'Pick the Customer and check the date and Place of supply.',
          'Pick the Dispatch godown, then add items with their quantities.',
          'Choose Save draft, or Save and issue to take the stock out.',
        ],
        tips: ['Stock comes back if you cancel an issued challan.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नया डिलीवरी चालान',
      description: 'गोदाम से निकलता माल दर्ज करें। चालान “जारी करें” होने पर स्टॉक घटता है।',
      synonyms: ['चालान बनाओ', 'नया चालान', 'challan banao', 'delivery note banao', 'maal bhejo'],
      guide: {
        steps: [
          '“चालान” टैब पर “नया चालान” दबाएँ।',
          '“ग्राहक” चुनें और तारीख व “आपूर्ति का स्थान” जाँचें।',
          '“भेजने का गोदाम” चुनें और मात्रा के साथ आइटम जोड़ें।',
          '“ड्राफ़्ट सहेजें” दबाएँ, या स्टॉक निकालने के लिए “सहेजें और जारी करें”।',
        ],
        tips: ['“जारी” चालान रद्द करने पर स्टॉक वापस आ जाता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.creditNotes',
    category: 'sales',
    route: '/sales/credit-notes',
    allOf: VIEW,
    related: ['web.sales.invoices'],
    en: {
      title: 'Credit notes',
      description: 'Returns and value adjustments raised against your invoices.',
      synonyms: ['sales return', 'customer return', 'credit memo', 'sales return list', 'goods returned by customer', 'discount after sale', 'create credit note', 'kasar', 'settlement discount', 'short payment', 'customer paid less', 'write off small balance'],
      guide: {
        steps: [
          'Open Sales from the left menu, then the Credit notes tab to see existing ones.',
          'To make a new one, open a posted invoice from the Invoices tab.',
          'Choose Create credit note and pick Goods return or Value adjustment.',
          'Set the return quantity or taxable amount for each line and add a Reason.',
          'Choose Save draft, then post it, or submit it if review is on.',
        ],
        tips: ['There is no New button here: a credit note always starts from an invoice.', 'It can never credit more than is left on the invoice.', 'A goods return brings stock back in when posted.', 'Short payment: open the invoice, then choose Settle balance.'],
      },
    },
    hi: {
      title: 'क्रेडिट नोट',
      description: 'इनवॉइस के विरुद्ध बने माल-वापसी और मूल्य समायोजन।',
      synonyms: ['क्रेडिट नोट', 'बिक्री वापसी', 'माल वापसी', 'sales return', 'credit note banao', 'customer ne maal wapas kiya', 'कसर', 'kasar', 'कम भुगतान', 'chhoot'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बिक्री” खोलें, फिर मौजूदा देखने के लिए “क्रेडिट नोट” टैब।',
          'नया बनाने के लिए “इनवॉइस” टैब से कोई पोस्ट हुआ इनवॉइस खोलें।',
          '“क्रेडिट नोट बनाएँ” दबाएँ और “माल वापसी” या “मूल्य समायोजन” चुनें।',
          'हर लाइन की वापसी मात्रा या “कर योग्य” रकम भरें और “कारण” लिखें।',
          '“ड्राफ़्ट सहेजें” दबाएँ, फिर “पोस्ट करें” चुनें, या समीक्षा चालू हो तो “जमा करें” चुनें।',
        ],
        tips: ['यहाँ “नया” बटन नहीं है: क्रेडिट नोट हमेशा इनवॉइस से शुरू होता है।', 'इनवॉइस में बची रकम से ज़्यादा का क्रेडिट नहीं बनता।', 'कम भुगतान: इनवॉइस खोलकर “बैलेंस सेटल करें” दबाएँ।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.client_fees',
    category: 'sales',
    route: '/sales/client-fees',
    allOf: VIEW,
    related: ['web.sales.invoices'],
    en: {
      title: 'Client fees',
      description: 'For accounting firms: turn the fees you bill your clients into GST invoices in your own books.',
      synonyms: ['invoice my clients', 'firm fees', 'bill clients', 'subscription fee invoice', 'plan fee invoice', 'GST invoice for fees'],
      guide: {
        steps: [
          'Open your own firm\'s company, then Sales, then Client fees.',
          'Tick the bills to invoice.',
          'Choose the Service item for your fee. Its GST rate is used.',
          'Choose Make draft invoices, then check and post each draft.',
        ],
        tips: ['The tab appears only in the company chosen under Plans, Billing settings in the admin portal.', 'Nothing is posted for you: every invoice starts as a draft.'],
      },
    },
    hi: {
      title: 'क्लाइंट फ़ीस',
      description: 'अकाउंटिंग फर्म के लिए: क्लाइंट को भेजे फ़ीस बिल को अपनी किताबों में GST इनवॉइस बनाएँ।',
      synonyms: ['क्लाइंट की फ़ीस', 'फर्म की फ़ीस', 'फ़ीस का इनवॉइस', 'client fee invoice', 'bill clients'],
      guide: {
        steps: [
          'अपनी फर्म की कंपनी खोलें, फिर “बिक्री”, फिर “क्लाइंट फ़ीस”।',
          'जिन बिलों का इनवॉइस बनाना है उन्हें चुनें।',
          'अपनी फ़ीस का सर्विस आइटम चुनें। उसी की GST दर लगेगी।',
          'ड्राफ़्ट इनवॉइस बनाएँ, फिर हर ड्राफ़्ट जाँचकर पोस्ट करें।',
        ],
        tips: ['यह टैब सिर्फ़ उस कंपनी में दिखता है जो एडमिन पोर्टल की बिलिंग सेटिंग्स में चुनी गई है।', 'कुछ भी अपने आप पोस्ट नहीं होता: हर इनवॉइस पहले ड्राफ़्ट होता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.recurring',
    category: 'sales',
    route: '/sales/recurring',
    allOf: VIEW,
    featureGate: 'recurring_invoices',
    related: ['web.sales.recurring.create', 'web.sales.invoices'],
    en: {
      title: 'Recurring invoices',
      description: 'Invoices that repeat on a schedule, such as rent, AMC or retainers.',
      synonyms: ['repeat invoices', 'subscription invoices', 'monthly invoices', 'automatic invoices', 'scheduled invoices', 'AMC invoices', 'rent invoices'],
      guide: {
        steps: [
          'Open Sales from the left menu, then the Recurring tab.',
          'Search by name to find a schedule.',
          'Check Next run and Generated to see when the next draft appears and how many were made.',
          'Open a schedule to change it, or choose New recurring invoice to add one.',
        ],
        tips: ['A ready draft waits for you on each due date; you still review and post it.'],
      },
    },
    hi: {
      title: 'आवर्ती इनवॉइस',
      description: 'तय अंतराल पर दोहराए जाने वाले इनवॉइस, जैसे किराया, AMC या रिटेनर।',
      synonyms: ['आवर्ती इनवॉइस', 'हर महीने का बिल', 'recurring invoice list', 'repeat bill', 'monthly bill'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बिक्री” खोलें, फिर “आवर्ती” टैब।',
          'शेड्यूल खोजने के लिए नाम से सर्च करें।',
          '“अगली बार” और “बने” देखें कि अगला ड्राफ़्ट कब बनेगा और कितने बने।',
          'शेड्यूल खोलकर बदलें, या नया जोड़ने के लिए “नया आवर्ती इनवॉइस” दबाएँ।',
        ],
        tips: ['हर देय तारीख पर ड्राफ़्ट तैयार मिलता है; जाँचकर “पोस्ट करें” आपको ही करना है।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.recurring.create',
    kind: 'action',
    category: 'sales',
    route: '/sales/recurring/new',
    allOf: CREATE,
    featureGate: 'recurring_invoices',
    related: ['web.sales.recurring'],
    en: {
      title: 'New recurring invoice',
      description: 'Set an invoice up once and a ready draft waits for you on each due date.',
      synonyms: ['create recurring invoice', 'set up repeat invoice', 'schedule invoice', 'automate invoice', 'make monthly invoice'],
      guide: {
        steps: [
          'Choose New recurring invoice on the Recurring tab.',
          'Give the schedule a name and pick the Customer.',
          'Set Repeat every (a number and a unit), the Day of the month, the Start date and when it Ends.',
          'Add the items with Qty, Rate and GST.',
          'Save it. A draft invoice is generated on each due date.',
        ],
        tips: ['Generated invoices are drafts. Review and post them as usual.'],
      },
    },
    hi: {
      title: 'नया आवर्ती इनवॉइस',
      description: 'इनवॉइस एक बार सेट करें और हर देय तारीख पर तैयार ड्राफ़्ट पाएँ।',
      synonyms: ['आवर्ती इनवॉइस बनाओ', 'recurring invoice banao', 'repeat bill set karo', 'har mahine ka invoice'],
      guide: {
        steps: [
          '“आवर्ती” टैब पर “नया आवर्ती इनवॉइस” दबाएँ।',
          'शेड्यूल का नाम दें और “ग्राहक” चुनें।',
          '“हर” (संख्या और इकाई), “महीने का दिन”, “शुरू की तारीख” और “समाप्ति” तय करें।',
          '“मात्रा”, “दर” और GST के साथ आइटम जोड़ें।',
          'सेव करें। हर देय तारीख पर ड्राफ़्ट इनवॉइस बनता है।',
        ],
        tips: ['बने हुए इनवॉइस ड्राफ़्ट होते हैं। उन्हें सामान्य तरह जाँचकर “पोस्ट करें” चुनें।'],
      },
    },
  }),
];
