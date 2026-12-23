import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const helpEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.help.directory',
    category: 'help',
    route: '/features',
    mode: 'any',
    allOf: [],
    suggested: true,
    en: {
      title: 'All features',
      description: 'Browse everything you can do here, grouped by area, and open any feature or read how to use it.',
      synonyms: ['all features', 'feature list', 'what can this app do', 'sitemap', 'menu', 'modules', 'help', 'feature directory', 'browse features'],
      guide: {
        steps: [
          'Scroll through the areas, listed in the same order as the sidebar, or pick one from the list on the left.',
          'Type in the filter box to narrow the cards. Any wording works, for example "stock listing" finds Items.',
          'Use the All, Available and Coming soon chips to show only what you can open today or what is on the way.',
          'Press Open to go to a feature, or How to use to read the steps without leaving this page.',
        ],
        tips: ['Press Ctrl or Cmd and K anywhere to search features from the top bar.'],
      },
    },
    hi: {
      title: 'सभी फीचर',
      description: 'यहाँ आप जो कुछ कर सकते हैं वह क्षेत्र के अनुसार देखें, कोई भी फीचर खोलें या उसका उपयोग पढ़ें।',
      synonyms: ['सभी फीचर', 'सुविधाएँ', 'sab features', 'फीचर सूची', 'मेन्यू', 'मॉड्यूल', 'सहायता'],
      guide: {
        steps: [
          'साइडबार के क्रम में दिए गए क्षेत्रों को देखें, या बाईं ओर की सूची से कोई क्षेत्र चुनें।',
          'कार्ड छोटे करने के लिए फ़िल्टर बॉक्स में लिखें। किसी भी शब्द से खोज चलती है, जैसे "stock listing" से आइटम मिलते हैं।',
          'सभी, उपलब्ध और जल्द आ रहा चिप से वही दिखाएँ जो आज खुल सकता है या आने वाला है।',
          'फीचर पर जाने के लिए खोलें दबाएँ, या इस पेज पर रहते हुए उपयोग कैसे करें पढ़ें।',
        ],
        tips: ['ऊपर की पट्टी से फीचर खोजने के लिए कहीं भी Ctrl या Cmd और K दबाएँ।'],
      },
    },
  }),
  webEntry({
    id: 'web.help.assistant',
    category: 'help',
    route: '/ask',
    mode: 'any',
    allOf: [],
    related: ['web.help.directory'],
    en: {
      title: 'Ask for help',
      description: 'Ask how to do something in your own words and get the steps and a link.',
      synonyms: ['ask a question', 'how do i', 'assistant', 'ai helper', 'chat help', 'support question'],
      guide: {
        steps: [
          'Open Ask for help.',
          'Type your question, for example how to raise a credit note.',
          'Read the steps and choose Open to go to the screen.',
        ],
        tips: ['It only guides you to things your role allows.', 'Your questions are not saved.'],
      },
    },
    hi: {
      title: 'मदद पूछें',
      description: 'अपने शब्दों में पूछें कि कोई काम कैसे करना है और चरण व लिंक पाएँ।',
      synonyms: ['प्रश्न पूछें', 'madad chahiye', 'sawal pucho', 'ai sahayak'],
      guide: {
        steps: [
          'Ask for help खोलें।',
          'अपना प्रश्न लिखें, जैसे क्रेडिट नोट कैसे बनाएँ।',
          'चरण पढ़ें और स्क्रीन पर जाने के लिए Open चुनें।',
        ],
        tips: ['यह केवल वही बताता है जिसकी आपकी भूमिका को अनुमति है।', 'आपके प्रश्न सहेजे नहीं जाते।'],
      },
    },
  }),
];
