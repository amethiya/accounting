import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

/** Moving whole books in and out (T-2101..T-2104). */
export const booksTransferEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.accounting.importBooks',
    category: 'accounting',
    route: '/import-books',
    allOf: ['imports.view'],
    related: ['web.accounting.importDocuments', 'web.accounting.exportBooks', 'web.accounting.settings'],
    en: {
      title: 'Bring in old books',
      description: 'Move accounts, items, opening balances and entries from Tally, BUSY, Miracle or Excel, with a preview and an undo.',
      synonyms: ['import from Tally', 'Tally import', 'BUSY import', 'Miracle import', 'import books', 'import opening balances', 'migrate from Tally', 'data migration', 'switch from Tally', 'import Excel', 'Tally XML', 'undo import'],
      guide: {
        steps: [
          'Open Accounting, then Bring in old books.',
          'Choose your old software and follow the steps to get the files out of it.',
          'Drop the files on the page. Tally gives two: Masters and Transactions.',
          'Answer the questions about names we do not know, then save.',
          'Compare the totals with the trial balance in your old software.',
          'Choose Bring in my books.',
        ],
        tips: [
          'Nothing is saved until the last step, and everything comes in together or not at all.',
          'You can undo an import afterwards.',
          'Old sales come in as accounting entries, not invoices, so they do not appear in GST returns. For real invoices and bills use Sales and purchases from Excel.',
        ],
      },
    },
    hi: {
      title: 'पुराने बहीखाते लाएँ',
      description: 'Tally, BUSY, Miracle या Excel से खाते, आइटम, शुरुआती शेष और एंट्री लाएँ, प्रीव्यू और वापसी के साथ।',
      synonyms: ['टैली से इम्पोर्ट', 'tally se data lao', 'purana data lao', 'बिज़ी से इम्पोर्ट', 'मिरेकल से इम्पोर्ट', 'डेटा माइग्रेशन', 'शुरुआती शेष इम्पोर्ट'],
      guide: {
        steps: [
          'Accounting खोलें, फिर पुराने बहीखाते लाएँ।',
          'अपना पुराना सॉफ़्टवेयर चुनें और फ़ाइलें निकालने के चरण देखें।',
          'फ़ाइलें पेज पर छोड़ें। Tally दो फ़ाइलें देता है: Masters और Transactions।',
          'जो नाम हमें नहीं पता, उनके सवालों के जवाब दें और सेव करें।',
          'योगों का पुराने सॉफ़्टवेयर के ट्रायल बैलेंस से मिलान करें।',
          'मेरे बहीखाते लाएँ दबाएँ।',
        ],
        tips: ['आखिरी चरण से पहले कुछ भी सेव नहीं होता, और सब कुछ एक साथ आता है या कुछ भी नहीं।', 'बाद में इम्पोर्ट वापस ले सकते हैं।', 'पुरानी बिक्री लेखा एंट्री के रूप में आती है, इसलिए GST रिटर्न में नहीं दिखती।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.importDocuments',
    category: 'accounting',
    route: '/import-documents',
    allOf: ['imports.view'],
    related: ['web.accounting.importBooks', 'web.sales.onlineShops', 'web.sales.invoices', 'web.purchases.bills'],
    en: {
      title: 'Sales and purchases from Excel',
      description: 'Upload one sheet of invoices and bills. Each becomes a real invoice or bill with GST, after you check it.',
      synonyms: ['import invoices', 'bring in bills', 'upload invoices from Excel', 'bulk invoices', 'bulk bills', 'sales register import', 'purchase register import', 'Excel to invoice', 'CSV invoices', 'import sales', 'import purchases', 'sample sheet'],
      guide: {
        steps: [
          'Open Accounting, then Sales and purchases from Excel.',
          'Download a sample sheet, or use your own with one line for each item.',
          'Drop the sheet on the page. Keep sales and purchases in separate sheets.',
          'If a column is not recognised, tell us what it holds and save.',
          'Compare the totals with your sheet and look at the rows with problems.',
          'Choose to post them now or to keep them as drafts, then make the invoices and bills.',
        ],
        tips: ['Leave the invoice number empty and we give your next number.', 'Uploading the same sheet again does not add an invoice or bill twice.', 'You can undo the whole sheet afterwards.'],
      },
    },
    hi: {
      title: 'Excel से बिक्री और खरीद',
      description: 'इनवॉइस और बिल की एक शीट अपलोड करें। आपकी जाँच के बाद हर एक GST के साथ असली इनवॉइस या बिल बनता है।',
      synonyms: ['इनवॉइस इम्पोर्ट', 'बिल इम्पोर्ट', 'excel se invoice', 'excel se bill', 'एक साथ इनवॉइस', 'बिक्री रजिस्टर इम्पोर्ट', 'खरीद रजिस्टर इम्पोर्ट', 'नमूना शीट'],
      guide: {
        steps: [
          'Accounting खोलें, फिर Excel से बिक्री और खरीद।',
          'नमूना शीट डाउनलोड करें, या अपनी शीट लें जिसमें हर आइटम की एक पंक्ति हो।',
          'शीट पेज पर छोड़ें। बिक्री और खरीद अलग-अलग शीट में रखें।',
          'कोई कॉलम न पहचाना जाए तो बताएँ कि उसमें क्या है और सेव करें।',
          'योगों का अपनी शीट से मिलान करें और समस्या वाली पंक्तियाँ देखें।',
          'अभी पोस्ट करना या ड्राफ़्ट रखना चुनें, फिर इनवॉइस और बिल बनाएँ।',
        ],
        tips: ['इनवॉइस नंबर खाली छोड़ें तो हम आपका अगला नंबर देंगे।', 'वही शीट दोबारा अपलोड करने से कोई इनवॉइस या बिल दो बार नहीं जुड़ता।', 'बाद में पूरी शीट वापस ले सकते हैं।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.onlineShops',
    category: 'sales',
    route: '/online-sales',
    allOf: ['imports.view'],
    related: ['web.gst.gstr1', 'web.accounting.importDocuments', 'web.sales.invoices'],
    en: {
      title: 'Online shop sales',
      description: 'Upload the monthly sales files of Amazon, Flipkart, Meesho or any other shop, so they reach GSTR-1, GSTR-3B and your books.',
      synonyms: ['Amazon sales', 'Flipkart sales', 'Meesho sales', 'e-commerce sales', 'ecommerce', 'marketplace sales', 'MTR report', 'Amazon MTR', 'Meesho GST report', 'Table 14', 'e-commerce operator', 'TCS by marketplace', 'online orders', 'Myntra', 'JioMart'],
      guide: {
        steps: [
          'Open Sales, then Online shop sales.',
          'Choose the shop and follow the steps to download its files for one month.',
          'Drop all files of that shop and month on the page together.',
          'Check the shop’s name and its GSTIN for tax collected.',
          'Compare the month’s totals with the shop’s own tax report.',
          'Choose Add these sales.',
        ],
        tips: ['Open zip files first and upload the files inside.', 'For any other shop, tell us which column holds the date, the state and the taxable value.', 'Uploading the same month again adds only what is new.', 'Every order counts in GSTR-1. Your books get one sales entry and one returns entry a month.'],
      },
    },
    hi: {
      title: 'ऑनलाइन दुकान की बिक्री',
      description: 'Amazon, Flipkart, Meesho या किसी और दुकान की महीने की बिक्री फ़ाइलें अपलोड करें, ताकि वे GSTR-1, GSTR-3B और बही में पहुँचें।',
      synonyms: ['अमेज़न बिक्री', 'फ्लिपकार्ट बिक्री', 'मीशो बिक्री', 'ई-कॉमर्स बिक्री', 'online dukan', 'amazon ki bikri', 'meesho gst report', 'ऑनलाइन ऑर्डर', 'Table 14'],
      guide: {
        steps: [
          'Sales खोलें, फिर ऑनलाइन दुकान की बिक्री।',
          'दुकान चुनें और एक महीने की फ़ाइलें डाउनलोड करने के चरण देखें।',
          'उस दुकान और महीने की सभी फ़ाइलें पेज पर साथ में छोड़ें।',
          'दुकान का नाम और टैक्स काटने वाला GSTIN जाँचें।',
          'महीने के योगों का दुकान की अपनी टैक्स रिपोर्ट से मिलान करें।',
          'यह बिक्री जोड़ें चुनें।',
        ],
        tips: ['Zip फ़ाइल पहले खोलें और अंदर की फ़ाइलें अपलोड करें।', 'किसी और दुकान के लिए बताएँ कि तारीख, राज्य और कर योग्य मूल्य किस कॉलम में हैं।', 'वही महीना दोबारा अपलोड करने पर सिर्फ़ नया जुड़ता है।', 'हर ऑर्डर GSTR-1 में गिना जाता है। बही में महीने की एक बिक्री और एक वापसी एंट्री बनती है।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.exportBooks',
    category: 'accounting',
    route: '/export-books',
    allOf: ['exports.export'],
    related: ['web.accounting.importBooks', 'web.accounting.trialBalance'],
    en: {
      title: 'Take your books out',
      description: 'Download accounts, items and entries as one file for Tally, or as a workbook for BUSY, Miracle and Excel.',
      synonyms: ['export to Tally', 'Tally export', 'export books', 'send to Tally', 'export to BUSY', 'download my data', 'export all data', 'data for my accountant', 'export vouchers'],
      guide: {
        steps: [
          'Open Accounting, then Take books out.',
          'Choose Tally, or BUSY, Miracle or Excel.',
          'Pick the dates you need.',
          'Keep accounts, items and opening balances on if the other software does not have them yet.',
          'Choose Download.',
        ],
        tips: ['For Tally, import Masters first and then Transactions, from the same file.', 'The file has posted entries only, without item quantities.'],
      },
    },
    hi: {
      title: 'अपने बहीखाते बाहर ले जाएँ',
      description: 'खाते, आइटम और एंट्री Tally के लिए एक फ़ाइल में, या BUSY, Miracle और Excel के लिए वर्कबुक में डाउनलोड करें।',
      synonyms: ['टैली में एक्सपोर्ट', 'tally me bhejo', 'डेटा डाउनलोड', 'बहीखाते एक्सपोर्ट', 'CA ko data bhejo'],
      guide: {
        steps: [
          'Accounting खोलें, फिर बहीखाते बाहर ले जाएँ।',
          'Tally, या BUSY, Miracle या Excel चुनें।',
          'तारीखें चुनें।',
          'दूसरे सॉफ़्टवेयर में खाते, आइटम और शुरुआती शेष न हों तो उन्हें चालू रखें।',
          'डाउनलोड करें दबाएँ।',
        ],
        tips: ['Tally में उसी फ़ाइल से पहले Masters और फिर Transactions इम्पोर्ट करें।', 'फ़ाइल में सिर्फ़ पोस्ट की गई एंट्री हैं, आइटम की मात्रा नहीं।'],
      },
    },
  }),
];
