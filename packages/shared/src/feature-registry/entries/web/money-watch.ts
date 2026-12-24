import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

/** Paying small suppliers in time, tax notices and cash in the next 90 days. */
export const moneyWatchEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.purchases.smallSuppliers',
    category: 'purchases',
    route: '/purchase/small-suppliers',
    allOf: ['purchase.view'],
    related: ['web.cashPlan.home'],
    en: {
      title: 'Small suppliers',
      description: 'Bills of micro and small businesses that must be paid within 15 or 45 days, and which ones are late.',
      synonyms: ['msme payment', '45 day rule', '43b(h)', '15 days payment', 'udyam', 'msme supplier', 'pay small suppliers in time', 'late payment to msme'],
      guide: {
        steps: [
          'Open Purchases, then Small suppliers, and choose Suppliers.',
          'Choose Record details on a supplier and enter what their Udyam certificate says.',
          'Choose Bills to pay to see each bill with its last day, the most urgent first.',
          'If the goods came after the bill date, choose Change start day and enter the day you accepted them.',
        ],
        tips: ['You get an alert 3 days before the last day.', 'Ask your chartered accountant about special cases.'],
      },
    },
    hi: {
      title: 'छोटे सप्लायर',
      description: 'माइक्रो और छोटे व्यवसायों के बिल जिन्हें 15 या 45 दिन में चुकाना है, और कौन से देर से हैं।',
      synonyms: ['एमएसएमई भुगतान', '45 दिन का नियम', 'उद्यम', 'छोटे सप्लायर को भुगतान'],
      guide: {
        steps: [
          'खरीद में छोटे सप्लायर खोलें और सप्लायर चुनें।',
          'सप्लायर पर जानकारी भरें दबाकर उद्यम सर्टिफ़िकेट की जानकारी लिखें।',
          'देने वाले बिल चुनें। हर बिल आखिरी दिन के साथ दिखेगा, सबसे ज़रूरी पहले।',
          'माल बिल की तारीख के बाद आया हो तो शुरू का दिन बदलें दबाकर वह दिन लिखें।',
        ],
        tips: ['आखिरी दिन से 3 दिन पहले अलर्ट मिलता है।', 'खास मामलों में अपने चार्टर्ड अकाउंटेंट से पूछें।'],
      },
    },
  }),
  webEntry({
    id: 'web.notices.list',
    category: 'gst',
    route: '/notices',
    allOf: ['gst.view'],
    related: ['web.practice.notices', 'web.gst.home'],
    en: {
      title: 'Tax notices',
      description: 'Notices from the tax office with the last day to reply, the person handling each one, the papers and the reply.',
      synonyms: ['income tax notice', 'gst notice', 'show cause notice', 'demand notice', 'scrutiny', 'asmt-10', 'drc-01', '143(1)', 'reply to notice', 'notice tracker'],
      guide: {
        steps: [
          'Open GST, then Tax notices, and choose Add notice.',
          'Enter what it is about, the reply date printed on it and who will handle it.',
          'Open the notice and choose Add papers to keep the notice and other papers with it.',
          'Reply on the government site, then choose Record reply here.',
          'Choose Close notice when the matter is over.',
        ],
        tips: ['The person handling it gets an alert 7 days and 2 days before the reply date.', 'Nothing is sent to the government from here.'],
      },
    },
    hi: {
      title: 'टैक्स नोटिस',
      description: 'टैक्स विभाग के नोटिस, जवाब की आखिरी तारीख, कौन देख रहा है, कागज़ और जवाब।',
      synonyms: ['आयकर नोटिस', 'जीएसटी नोटिस', 'नोटिस का जवाब', 'कारण बताओ नोटिस'],
      guide: {
        steps: [
          'GST में टैक्स नोटिस खोलें और नोटिस जोड़ें दबाएँ।',
          'किस बारे में है, जवाब की छपी हुई तारीख और कौन देखेगा, यह लिखें।',
          'नोटिस खोलें और कागज़ जोड़ें दबाकर नोटिस और दूसरे कागज़ रखें।',
          'सरकारी साइट पर जवाब दें, फिर यहाँ जवाब दर्ज करें दबाएँ।',
          'मामला खत्म होने पर नोटिस बंद करें दबाएँ।',
        ],
        tips: ['जो देख रहा है उसे जवाब की तारीख से 7 दिन और 2 दिन पहले अलर्ट मिलता है।', 'यहाँ से सरकार को कुछ नहीं जाता।'],
      },
    },
  }),
  webEntry({
    id: 'web.practice.notices',
    category: 'practice',
    mode: 'practice',
    route: '/practice/notices',
    allOf: ['gst.view'],
    related: ['web.notices.list', 'web.practice.gstStatus'],
    en: {
      title: 'Tax notices of all clients',
      description: 'Which clients have a tax notice waiting, by when it must be answered and who handles it.',
      synonyms: ['client notices', 'notices of all clients', 'pending notices', 'notice due dates'],
      guide: {
        steps: [
          'Open Tax notices from the left menu in practice mode.',
          'Choose the Reply is late card to see the most urgent ones.',
          "Select a notice to open it in that client's books.",
        ],
      },
    },
    hi: {
      title: 'सभी क्लाइंट के टैक्स नोटिस',
      description: 'किस क्लाइंट का टैक्स नोटिस बाकी है, कब तक जवाब देना है और कौन देख रहा है।',
      synonyms: ['क्लाइंट के नोटिस', 'बाकी नोटिस'],
      guide: {
        steps: [
          'प्रैक्टिस मोड में बाएँ मेन्यू से टैक्स नोटिस खोलें।',
          'सबसे ज़रूरी नोटिस देखने के लिए जवाब में देर कार्ड दबाएँ।',
          'नोटिस चुनें, वह उसी क्लाइंट की किताबों में खुलेगा।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.cashPlan.home',
    category: 'banking',
    route: '/banking/cash-plan',
    allOf: ['banking.view'],
    related: ['web.purchases.smallSuppliers'],
    en: {
      title: 'Cash in the next 90 days',
      description: 'How much money you will have each day, from invoices, bills, loans and regular costs that are due.',
      synonyms: ['cash flow forecast', 'cash forecast', 'cash flow planning', 'will I run out of money', 'future bank balance', 'money coming in and going out'],
      guide: {
        steps: [
          'Open Banking, then Next 90 days.',
          'Choose Set limit and enter the least money you want to keep.',
          'Choose Add an amount for salaries, rent, tax and anything else not in your bills.',
          'Look at the chart: where the line falls below your limit, collect sooner or pay later.',
        ],
        tips: ['Late customer invoices are shown but not counted, because nobody knows when they will be paid.', 'Nothing here changes your books.'],
      },
    },
    hi: {
      title: 'अगले 90 दिन का पैसा',
      description: 'देय इनवॉइस, बिल, लोन और नियमित खर्च के हिसाब से हर दिन आपके पास कितना पैसा होगा।',
      synonyms: ['कैश फ्लो', 'पैसा कब कम होगा', 'आगे का बैंक बैलेंस'],
      guide: {
        steps: [
          'बैंकिंग में अगले 90 दिन खोलें।',
          'सीमा तय करें दबाएँ और कम से कम कितना पैसा रखना है वह लिखें।',
          'वेतन, किराया, टैक्स जैसी चीज़ों के लिए रकम जोड़ें दबाएँ।',
          'चार्ट देखें: जहाँ लाइन सीमा से नीचे जाए, वहाँ जल्दी वसूलें या बाद में भुगतान करें।',
        ],
        tips: ['बकाया ग्राहक इनवॉइस दिखते हैं पर गिने नहीं जाते, क्योंकि वे कब मिलेंगे यह पता नहीं।', 'यहाँ कुछ भी आपकी किताबें नहीं बदलता।'],
      },
    },
  }),
];
