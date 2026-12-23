import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

/** Moving whole books in and out (T-2101..T-2104). */
export const booksTransferEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.accounting.importBooks',
    category: 'accounting',
    route: '/import-books',
    allOf: ['imports.view'],
    related: ['web.accounting.exportBooks', 'web.accounting.settings'],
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
          'Old sales come in as accounting entries, not invoices, so they do not appear in GST returns.',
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
