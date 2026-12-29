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
          '“मदद पूछें” खोलें।',
          'अपना प्रश्न लिखें, जैसे क्रेडिट नोट कैसे बनाएँ।',
          'चरण पढ़ें और स्क्रीन पर जाने के लिए “खोलें” चुनें।',
        ],
        tips: ['यह केवल वही बताता है जिसकी आपकी भूमिका को अनुमति है।', 'आपके प्रश्न सहेजे नहीं जाते।'],
      },
    },
  }),
  webEntry({
    id: 'web.help.change_password',
    kind: 'action',
    category: 'help',
    route: '/?change=password',
    mode: 'any',
    allOf: [],
    en: {
      title: 'Change password',
      description: 'Set a new password for your own sign-in.',
      synonyms: ['change password', 'new password', 'update password', 'reset my password', 'password settings', 'login password', 'security'],
      guide: {
        steps: [
          'Open the menu with your name at the top right and choose Change password.',
          'Type the password you use today.',
          'Type the new password twice and press Change password.',
          'Sign in again with the new password.',
        ],
        tips: ['Every phone and computer that was signed in is signed out.', 'If you forgot your password, use Forgot password on the sign-in page.'],
      },
    },
    hi: {
      title: 'अपना पासवर्ड बदलें',
      description: 'अपने साइन-इन के लिए नया पासवर्ड रखें।',
      synonyms: ['मेरा पासवर्ड', 'नया पासवर्ड', 'password badle', 'लॉगिन पासवर्ड', 'सुरक्षा'],
      guide: {
        steps: [
          'ऊपर दाईं ओर अपने नाम वाला मेन्यू खोलें और पासवर्ड बदलें चुनें।',
          'आज का पासवर्ड लिखें।',
          'नया पासवर्ड दो बार लिखें और पासवर्ड बदलें दबाएँ।',
          'नए पासवर्ड से फिर साइन इन करें।',
        ],
        tips: ['जो भी फोन या कंप्यूटर साइन इन था, वह साइन आउट हो जाएगा।', 'पासवर्ड भूल गए हों तो साइन-इन पेज पर पासवर्ड भूल गए चुनें।'],
      },
    },
  }),
  webEntry({
    id: 'web.help.colors',
    kind: 'action',
    category: 'help',
    route: '/?change=colors',
    mode: 'any',
    allOf: [],
    en: {
      title: 'Colours',
      description: 'Choose the colours of your own screen from ten calm combinations, in light and dark.',
      synonyms: ['change colour', 'change color', 'change theme', 'theme colour', 'colour combination', 'screen colours', 'app colours', 'look of the app'],
      keywords: ['appearance', 'navy', 'grey', 'palette'],
      guide: {
        steps: [
          'Open the menu with your name at the top right and choose Colours.',
          'Press a combination. The screen changes at once, so try a few.',
          'Press Done. To go back, open Colours again and press Standard.',
        ],
        tips: ['Only your own screen changes, on this browser. Other people and printed papers keep their look.', 'Light and Dark are in the same menu and work with every combination.'],
      },
    },
    hi: {
      title: 'रंग',
      description: 'दस शांत मेलों में से अपनी स्क्रीन के रंग चुनें, हल्के और गहरे दोनों रूप में।',
      synonyms: ['रंग बदलें', 'थीम बदलें', 'स्क्रीन का रंग', 'rang badle', 'ऐप का रूप'],
      guide: {
        steps: [
          'ऊपर दाईं ओर अपने नाम वाला मेन्यू खोलें और रंग चुनें।',
          'कोई मेल दबाएँ। स्क्रीन तुरंत बदलती है, इसलिए कुछ आज़माकर देखें।',
          'हो गया दबाएँ। वापस जाने के लिए रंग फिर खोलें और सामान्य दबाएँ।',
        ],
        tips: ['केवल आपकी अपनी स्क्रीन इस ब्राउज़र पर बदलती है। दूसरे लोगों की स्क्रीन और छपे काग़ज़ वैसे ही रहते हैं।', 'हल्का और गहरा रूप उसी मेन्यू में है और हर मेल के साथ चलता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.help.two_step',
    kind: 'action',
    category: 'help',
    route: '/?change=two-step',
    mode: 'any',
    allOf: [],
    en: {
      title: 'Two-step sign-in',
      description: 'Ask for a code from your phone as well as your password when you sign in.',
      synonyms: ['two-step sign-in', 'two factor', '2fa', 'mfa', 'authenticator app', 'otp login', 'recovery codes'],
      guide: {
        steps: [
          'Open the menu with your name at the top right and choose Two-step sign-in.',
          'Type your password and press Continue.',
          'Scan the QR code with an authenticator app on your phone and type the 6 digits it shows.',
          'Save the recovery codes somewhere safe. They are shown only once.',
        ],
        tips: ['A recovery code signs you in if you lose your phone. Each works once.', 'To change phones, turn it off and on again.'],
      },
    },
    hi: {
      title: 'दो-चरणीय साइन इन',
      description: 'साइन इन करते समय पासवर्ड के साथ फ़ोन का कोड भी माँगें।',
      synonyms: ['दो-चरणीय साइन इन', 'दो चरण लॉगिन', '2fa', 'otp login', 'ऑथेंटिकेटर ऐप', 'रिकवरी कोड'],
      guide: {
        steps: [
          'ऊपर दाईं ओर अपने नाम वाला मेन्यू खोलें और दो-चरणीय साइन इन चुनें।',
          'अपना पासवर्ड लिखें और आगे बढ़ें दबाएँ।',
          'फ़ोन के ऑथेंटिकेटर ऐप से QR कोड स्कैन करें और ऐप में दिख रहे 6 अंक लिखें।',
          'रिकवरी कोड सुरक्षित जगह सहेजें। ये केवल एक बार दिखते हैं।',
        ],
        tips: ['फ़ोन खो जाए तो रिकवरी कोड से साइन इन करें। हर कोड एक बार चलता है।', 'फ़ोन बदलना हो तो इसे बंद करके फिर चालू करें।'],
      },
    },
  }),
];
