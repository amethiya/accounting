import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const practiceEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.practice.clients',
    category: 'practice',
    mode: 'practice',
    route: '/practice/clients',
    allOf: ['company.view'],
    related: ['web.practice.review', 'web.practice.team'],
    en: {
      title: 'Practice clients',
      description: 'The client companies your firm keeps books for. Add one, open its books or assign staff.',
      synonyms: ['client list', 'client companies', 'add client', 'my client companies', 'practice clients', 'customers of my firm'],
      guide: {
        steps: [
          'Open Clients from the left menu in practice mode.',
          'Choose Add client and fill the client name, GSTIN, PAN and financial year start.',
          'Use Open books on a client row to work in that company.',
          'Use Assign staff to choose which team members can work on it.',
          'Use End engagement when you stop serving a client.',
        ],
        tips: ['The state fills in from the GSTIN.', 'Filter by Revoked to see clients who withdrew access.'],
      },
    },
    hi: {
      title: 'प्रैक्टिस क्लाइंट',
      description: 'वे क्लाइंट कंपनियाँ जिनकी बही आपकी फ़र्म सँभालती है। जोड़ें, बही खोलें या स्टाफ़ लगाएँ।',
      synonyms: ['प्रैक्टिस क्लाइंट', 'firm client list', 'ग्राहक कंपनियाँ', 'client jodo'],
      guide: {
        steps: [
          'प्रैक्टिस मोड में बाएँ मेन्यू से Clients खोलें।',
          'Add client दबाकर क्लाइंट का नाम, GSTIN, PAN और वित्त वर्ष की शुरुआत भरें।',
          'क्लाइंट की पंक्ति पर Open books से उस कंपनी में काम करें।',
          'Assign staff से चुनें कि कौन-से टीम सदस्य उस पर काम करेंगे।',
          'क्लाइंट की सेवा बंद करनी हो तो End engagement दबाएँ।',
        ],
        tips: ['GSTIN से राज्य अपने आप भर जाता है।', 'Revoked फ़िल्टर से वे क्लाइंट दिखते हैं जिन्होंने पहुँच हटा ली।'],
      },
    },
  }),
  webEntry({
    id: 'web.practice.review',
    category: 'practice',
    mode: 'practice',
    route: '/practice/review',
    allOf: ['company.view'],
    suggested: true,
    related: ['web.practice.clients', 'web.home.approvals'],
    en: {
      title: 'Client review queue',
      description: 'Documents your clients submitted for you to check, across all client companies.',
      synonyms: ['client review queue', 'client documents to check', 'practice review inbox', 'pending client reviews', 'accountant review queue'],
      guide: {
        steps: [
          'Open Review from the left menu in practice mode.',
          'Use the Submitted, Returned and Recently decided tabs.',
          'Open a document to compare it with any earlier version and read comments.',
          'Choose Approve to post it, or Return to send it back with a reason.',
          'Tick several clean documents and approve them in bulk.',
        ],
        tips: ['Documents with warnings must be opened one by one.', 'You can correct a document before approving it.'],
      },
    },
    hi: {
      title: 'क्लाइंट समीक्षा कतार',
      description: 'सभी क्लाइंट कंपनियों से वे दस्तावेज़ जो उन्होंने आपकी जाँच के लिए भेजे।',
      synonyms: ['क्लाइंट समीक्षा कतार', 'क्लाइंट के दस्तावेज़ जाँचो', 'jaanch ke documents', 'client review'],
      guide: {
        steps: [
          'प्रैक्टिस मोड में बाएँ मेन्यू से Review खोलें।',
          'Submitted, Returned और Recently decided टैब इस्तेमाल करें।',
          'दस्तावेज़ खोलकर पिछले संस्करण से तुलना करें और टिप्पणियाँ पढ़ें।',
          'पोस्ट करने के लिए Approve, या कारण के साथ वापस भेजने के लिए Return दबाएँ।',
          'कई साफ़ दस्तावेज़ चुनकर एक साथ मंज़ूर करें।',
        ],
        tips: ['चेतावनी वाले दस्तावेज़ एक-एक करके खोलने होते हैं।', 'मंज़ूर करने से पहले दस्तावेज़ सुधारा जा सकता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.practice.gstStatus',
    category: 'practice',
    mode: 'practice',
    route: '/practice/gst',
    allOf: ['company.view'],
    suggested: true,
    related: ['web.gst.home', 'web.practice.clients'],
    en: {
      title: 'GST status',
      description: 'Which clients have filed GSTR-1 and GSTR-3B for a month, and who is late.',
      synonyms: [
        'client GST status',
        'GST filing tracker',
        'GST compliance tracker',
        'pending GST returns',
        'overdue GST returns',
        'which clients filed GSTR-1',
        'GSTR-3B pending clients',
        'return filing status',
      ],
      guide: {
        steps: [
          'Open GST status from the left menu in practice mode and pick the month.',
          'Choose the Overdue card to see only the clients who are late.',
          'Choose Open GST on a client to work on that return in their books.',
          'File on the GST portal, then use Mark as filed on the return. The client shows as Filed here.',
        ],
        tips: ['Clients who file quarterly show the quarter that the month falls in.', 'This page does not file anything with the government.'],
      },
    },
    hi: {
      title: 'GST स्थिति',
      description: 'किन क्लाइंट ने महीने का GSTR-1 और GSTR-3B दाखिल किया, और कौन देर से है।',
      synonyms: ['जीएसटी स्थिति', 'क्लाइंट जीएसटी स्थिति', 'बकाया रिटर्न', 'kis client ka gst baaki'],
      guide: {
        steps: [
          'प्रैक्टिस मोड में बाएँ मेन्यू से GST स्थिति खोलें और महीना चुनें।',
          'केवल देर वाले क्लाइंट देखने के लिए देर हो चुकी कार्ड दबाएँ।',
          'उस रिटर्न पर काम करने के लिए क्लाइंट की पंक्ति में GST खोलें दबाएँ।',
          'GST पोर्टल पर रिटर्न भरें, फिर रिटर्न पर दाखिल चिह्नित करें दबाएँ। यहाँ क्लाइंट दाखिल दिखेगा।',
        ],
        tips: ['तिमाही रिटर्न वाले क्लाइंट के लिए वह तिमाही दिखती है जिसमें महीना आता है।', 'यह पेज सरकार के पास कुछ दाखिल नहीं करता।'],
      },
    },
  }),
  webEntry({
    id: 'web.practice.requests',
    category: 'practice',
    mode: 'practice',
    route: '/practice/requests',
    allOf: ['tasks.view'],
    suggested: true,
    related: ['web.practice.review', 'web.requests.raise'],
    en: {
      title: 'Client requests list',
      description: 'Every open question and document request across your clients, starting with what they have answered.',
      synonyms: [
        'client queries',
        'all client queries',
        'pending documents from clients',
        'document requests list',
        'query tracker',
        'follow up with clients',
        'outstanding queries',
      ],
      guide: {
        steps: [
          'Open Client requests from the left menu in practice mode.',
          'The list starts with requests the clients have answered. Use the cards to switch to Waiting on clients or Overdue.',
          'Narrow the list by client, kind or search words.',
          'Open a row to read the reply, answer, then Resolve it. You stay in the firm.',
          'Choose Next answered request to carry on, or Request documents to ask a client for files.',
        ],
        tips: ['The number beside Client requests in the menu is how many answers wait for you.', 'Open the client books from the request page when you need the entry itself.'],
      },
    },
    hi: {
      title: 'क्लाइंट अनुरोध सूची',
      description: 'आपके सभी क्लाइंट के खुले सवाल और दस्तावेज़ अनुरोध, पहले वे जिनका जवाब आ चुका है।',
      synonyms: ['क्लाइंट अनुरोध', 'क्लाइंट के जवाब', 'क्लाइंट से बाकी दस्तावेज़', 'client ki queries'],
      guide: {
        steps: [
          'प्रैक्टिस मोड में बाएँ मेन्यू से Client requests खोलें।',
          'सूची में पहले वे अनुरोध दिखते हैं जिनका क्लाइंट ने जवाब दिया है। कार्ड से Waiting on clients या Overdue पर जाएँ।',
          'क्लाइंट, प्रकार या शब्द खोजकर सूची छोटी करें।',
          'किसी पंक्ति को खोलकर जवाब पढ़ें, उत्तर दें और फिर Resolve करें। आप फ़र्म में ही रहते हैं।',
          'आगे बढ़ने के लिए Next answered request दबाएँ, या क्लाइंट से फ़ाइलें माँगने के लिए Request documents।',
        ],
        tips: ['मेन्यू में Client requests के पास की संख्या बताती है कि कितने जवाब आपकी प्रतीक्षा में हैं।', 'एंट्री देखनी हो तो अनुरोध पेज से क्लाइंट की बही खोलें।'],
      },
    },
  }),
  webEntry({
    id: 'web.practice.team',
    category: 'practice',
    mode: 'practice',
    route: '/practice/team',
    allOf: ['users.view'],
    related: ['web.practice.clients'],
    en: {
      title: 'Firm team',
      description: 'The people in your firm: invite staff, change roles and deactivate leavers.',
      synonyms: ['firm team', 'practice team', 'add staff to firm', 'firm users', 'my staff', 'article assistants'],
      guide: {
        steps: [
          'Open Team from the left menu in practice mode.',
          'Choose Invite and enter the email, name and roles.',
          'Watch pending invitations on the Invitations tab and Revoke any you sent by mistake.',
          'Use Change roles on a member to adjust what they can do.',
        ],
        tips: ['Deactivate a member who has left. You can reactivate them later.'],
      },
    },
    hi: {
      title: 'फ़र्म टीम',
      description: 'आपकी फ़र्म के लोग: स्टाफ़ को आमंत्रित करें, भूमिकाएँ बदलें और छोड़ चुके लोगों को बंद करें।',
      synonyms: ['फ़र्म टीम', 'firm team', 'staff jodo', 'फ़र्म के लोग'],
      guide: {
        steps: [
          'प्रैक्टिस मोड में बाएँ मेन्यू से Team खोलें।',
          'Invite दबाकर ईमेल, नाम और भूमिकाएँ भरें।',
          'Invitations टैब में लंबित आमंत्रण देखें और गलती से भेजे हुए Revoke करें।',
          'किसी सदस्य की Change roles से तय करें कि वह क्या कर सकता है।',
        ],
        tips: ['जो सदस्य जा चुका है उसे Deactivate करें। बाद में फिर चालू किया जा सकता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.practice.activity',
    category: 'practice',
    mode: 'practice',
    route: '/practice/activity',
    allOf: ['audit.view'],
    related: ['web.practice.team', 'web.settings.audit'],
    en: {
      title: 'Activity log',
      description: 'Changes made in your firm: team, client engagements and firm settings. Client books changes are in each client\'s Audit log.',
      synonyms: ['firm activity log', 'practice audit trail', 'team activity', 'who changed what in my firm', 'engagement history', 'firm audit log'],
      guide: {
        steps: [
          'Open Activity log from the left menu in practice mode.',
          'Pick the dates. The last 30 days show by default.',
          'Narrow the list by user, area or action.',
          'Open an entry to see what changed.',
          'Choose Export to download the filtered list.',
        ],
        tips: ['Entries cannot be edited or deleted.', 'To see changes in a client\'s books, open that client and use its Audit log.'],
      },
    },
    hi: {
      title: 'गतिविधि लॉग',
      description: 'आपकी फ़र्म में हुए बदलाव: टीम, क्लाइंट एंगेजमेंट और फ़र्म सेटिंग। क्लाइंट की बही के बदलाव हर क्लाइंट के ऑडिट लॉग में हैं।',
      synonyms: ['फ़र्म गतिविधि लॉग', 'टीम गतिविधि', 'practice audit trail', 'firm me kisne kya badla'],
      guide: {
        steps: [
          'प्रैक्टिस मोड में बाएँ मेन्यू से Activity log खोलें।',
          'तारीखें चुनें। डिफ़ॉल्ट में पिछले 30 दिन दिखते हैं।',
          'यूज़र, क्षेत्र या कार्रवाई से सूची छाँटें।',
          'किसी प्रविष्टि को खोलकर देखें कि क्या बदला।',
          'छँटी हुई सूची डाउनलोड करने के लिए Export दबाएँ।',
        ],
        tips: ['प्रविष्टियाँ बदली या मिटाई नहीं जा सकतीं।', 'क्लाइंट की बही के बदलाव देखने के लिए उस क्लाइंट को खोलकर उसका Audit log देखें।'],
      },
    },
  }),
];
