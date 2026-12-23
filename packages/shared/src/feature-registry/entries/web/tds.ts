import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const TV = ['tds.view'];

/** T-4902 (M13): tax deducted on payments (TDS) and collected on sales (TCS). */
export const tdsEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.tds.home',
    category: 'gst',
    route: '/tds',
    allOf: TV,
    related: ['web.tds.parties', 'web.tds.settings'],
    en: {
      title: 'TDS and TCS',
      description: 'Tax held back from supplier payments or added to certain sales, quarter by quarter: record it, pay it, and download the figures for the return.',
      synonyms: ['TDS', 'TCS', 'tax deducted at source', 'tax collected at source', 'withholding tax', 'TDS challan', 'TDS payment', 'TDS return', 'Form 140', 'Form 143', '26Q', '27EQ', 'late TDS interest'],
      guide: {
        steps: [
          'Open TDS and TCS from the left menu and pick the quarter.',
          'Under To record, use Record on each bill, or No tax if the payment is not covered.',
          'Pay the tax on the government website by the date shown for each month.',
          'Tick the entries you paid and use Record payment.',
          'Download the working file and use it to prepare the return.',
        ],
        tips: ['A bill appears only when tax is due, which can be after the yearly limit is passed.', 'This app does not pay the tax or file the return.'],
      },
    },
    hi: {
      title: 'TDS और TCS',
      description: 'सप्लायर के भुगतान से काटा या कुछ बिक्री पर जोड़ा गया टैक्स, तिमाही के हिसाब से: दर्ज करें, चुकाएँ और रिटर्न के आँकड़े डाउनलोड करें।',
      synonyms: ['टीडीएस', 'टीसीएस', 'स्रोत पर कर कटौती', 'टीडीएस चालान', 'टीडीएस रिटर्न', 'tds katna', 'tds bharna'],
      guide: {
        steps: [
          'बाएँ मेन्यू से TDS और TCS खोलें और तिमाही चुनें।',
          'दर्ज करना है सूची में हर बिल पर दर्ज करें दबाएँ, या टैक्स न लगता हो तो टैक्स नहीं।',
          'हर महीने की दिखाई तारीख तक सरकारी वेबसाइट पर टैक्स चुकाएँ।',
          'जिन प्रविष्टियों का टैक्स चुकाया उन्हें चुनकर भुगतान दर्ज करें।',
          'कार्य-फ़ाइल डाउनलोड करें और उससे रिटर्न तैयार करें।',
        ],
        tips: ['बिल तभी दिखता है जब टैक्स लगता है, जो साल की सीमा पार होने के बाद भी हो सकता है।', 'यह ऐप न टैक्स चुकाता है, न रिटर्न भरता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.tds.heldBack',
    category: 'gst',
    route: '/tds/held-back',
    allOf: TV,
    related: ['web.tds.home', 'web.sales.invoices'],
    en: {
      title: 'Tax customers held back',
      description: 'Some customers deduct tax (TDS) before they pay you. Track it here so you can claim it.',
      synonyms: ['TDS receivable', 'TDS deducted by customer', 'customer deducted TDS', 'claim TDS', 'TDS certificate', 'Form 16A', 'Form 131', '26AS', 'Form 168', 'short payment by customer', 'tax credit'],
      guide: {
        steps: [
          'Open Tax customers held back under TDS and TCS and pick the tax year.',
          'Under Paid short, use Record on an invoice once the customer confirms they deducted tax. For anything else use Record tax held back.',
          'When the certificate comes, use Add proof and enter its number.',
          'Tick that it shows in your yearly tax statement. The amount is then ready to claim.',
          'Download the list for whoever prepares your income tax return.',
        ],
        tips: ['The invoice shows as paid by the tax held back, so you do not chase the customer for it.', 'This app does not file your income tax return.'],
      },
    },
    hi: {
      title: 'ग्राहकों का काटा टैक्स',
      description: 'कुछ ग्राहक भुगतान से पहले टैक्स (TDS) काटते हैं। उसे यहाँ रखें ताकि आप वापस माँग सकें।',
      synonyms: ['ग्राहक ने टीडीएस काटा', 'टीडीएस वापसी', 'टीडीएस प्रमाणपत्र', 'फ़ॉर्म 16A', 'customer ne tds kata', 'tds claim karna'],
      guide: {
        steps: [
          'TDS और TCS में ग्राहकों का काटा टैक्स खोलें और कर वर्ष चुनें।',
          'कम भुगतान वाली सूची में दर्ज करें दबाएँ, जब ग्राहक बता दे कि उसने टैक्स काटा। बाकी के लिए काटा गया टैक्स दर्ज करें दबाएँ।',
          'प्रमाणपत्र मिलने पर प्रमाण जोड़ें दबाकर उसका नंबर भरें।',
          'सालाना टैक्स स्टेटमेंट में दिखे तो वह चुनें। अब यह राशि माँगने को तैयार है।',
          'आयकर रिटर्न बनाने वाले के लिए सूची डाउनलोड करें।',
        ],
        tips: ['काटे गए टैक्स जितना इनवॉइस चुकाया दिखता है, ताकि ग्राहक से दोबारा न माँगें।', 'यह ऐप आयकर रिटर्न नहीं भरता।'],
      },
    },
  }),
  webEntry({
    id: 'web.tds.parties',
    category: 'gst',
    route: '/tds/parties',
    allOf: TV,
    related: ['web.tds.home'],
    en: {
      title: 'Parties and tax types',
      description: 'Say once what you pay each supplier for, so the right TDS rate and yearly limit are used.',
      synonyms: ['TDS rate', 'TDS section', 'TDS limit', 'TDS threshold', 'contractor TDS', 'rent TDS', 'professional fees TDS', '194C', '194J', '194I', '194H', '194Q', '206C'],
      guide: {
        steps: ['Open Parties and types under TDS and TCS.', 'Choose Deducted for suppliers or Collected for customers.', 'Pick a type for each party that needs one.', 'Go back to This quarter to see the tax that is due.'],
        tips: ['Leave a party as Not set if no tax applies.', 'Add the PAN in the party record. Without it a higher rate is used.'],
      },
    },
    hi: {
      title: 'पार्टियाँ और टैक्स प्रकार',
      description: 'एक बार बताएँ कि हर सप्लायर को किस काम का भुगतान करते हैं, ताकि सही TDS दर और साल की सीमा लगे।',
      synonyms: ['टीडीएस दर', 'टीडीएस सीमा', 'ठेकेदार टीडीएस', 'किराया टीडीएस'],
      guide: {
        steps: ['TDS और TCS में पार्टियाँ और प्रकार खोलें।', 'सप्लायर के लिए काटा गया या ग्राहक के लिए वसूला गया चुनें।', 'जिस पार्टी को ज़रूरत हो उसका प्रकार चुनें।', 'देय टैक्स देखने के लिए यह तिमाही पर लौटें।'],
        tips: ['टैक्स न लगता हो तो तय नहीं रहने दें।', 'पार्टी के रिकॉर्ड में PAN जोड़ें। उसके बिना ज़्यादा दर लगती है।'],
      },
    },
  }),
  webEntry({
    id: 'web.tds.settings',
    category: 'gst',
    route: '/tds/settings',
    allOf: TV,
    related: ['web.tds.home'],
    en: {
      title: 'TDS settings',
      description: 'Your tax deduction number (TAN) and the person responsible, as the quarterly return asks for them.',
      synonyms: ['TAN', 'tax deduction account number', 'TDS settings', 'person responsible for TDS', 'deductor details'],
      guide: {
        steps: ['Open TDS settings under TDS and TCS.', 'Enter the TAN and the person responsible.', 'Save.'],
        tips: ['These details are printed on the working file.'],
      },
    },
    hi: {
      title: 'TDS सेटिंग',
      description: 'आपका टैक्स कटौती नंबर (TAN) और ज़िम्मेदार व्यक्ति, जैसा तिमाही रिटर्न में माँगा जाता है।',
      synonyms: ['टैन नंबर', 'टीडीएस सेटिंग', 'TAN number'],
      guide: {
        steps: ['TDS और TCS में TDS सेटिंग खोलें।', 'TAN और ज़िम्मेदार व्यक्ति भरें।', 'सहेजें।'],
        tips: ['ये जानकारी कार्य-फ़ाइल पर छपती है।'],
      },
    },
  }),
];
