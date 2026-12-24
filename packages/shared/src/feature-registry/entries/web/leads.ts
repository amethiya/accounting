import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const leadsEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.leads.board',
    category: 'sales',
    route: '/leads/board',
    allOf: ['crm.view'],
    featureGate: 'crm',
    related: ['web.leads.list', 'web.leads.followUps'],
    en: {
      title: 'Lead board',
      description: 'Every open lead in columns, one for each step from first contact to sale.',
      synonyms: ['sales pipeline', 'kanban', 'deal stages', 'crm board'],
      guide: {
        steps: [
          'Turn on Sales leads under Settings, Features.',
          'Open Sales, then Sales leads.',
          'Drag a card to the next column, or use its Move to box.',
        ],
      },
    },
    hi: {
      title: 'लीड बोर्ड',
      description: 'हर खुली लीड चरण के हिसाब से कॉलम में।',
      synonyms: ['सेल्स पाइपलाइन', 'लीड के चरण'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “सेल्स लीड” चालू करें।',
          '“बिक्री” में “सेल्स लीड” खोलें।',
          'कार्ड को अगले कॉलम में खींचें, या “कॉलम” के बॉक्स से दूसरा कॉलम चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.leads.list',
    category: 'sales',
    route: '/leads/list',
    allOf: ['crm.view'],
    featureGate: 'crm',
    related: ['web.leads.board'],
    en: {
      title: 'Sales leads',
      description: 'People who may buy from you, with phone, likely value and next follow-up.',
      synonyms: ['prospects', 'enquiries', 'potential customers', 'convert lead to customer', 'crm'],
      guide: {
        steps: [
          'Open Sales, then Sales leads, then All leads.',
          'Choose Add lead and enter the name and how they found you.',
          'Open the lead to note calls and set a follow-up.',
          'When they agree, choose Won: make customer.',
        ],
        tips: ['Add the items they want and a quotation can be started for you.'],
      },
    },
    hi: {
      title: 'सेल्स लीड',
      description: 'जो लोग आपसे खरीद सकते हैं, फ़ोन, संभावित रकम और अगले फ़ॉलो-अप के साथ।',
      synonyms: ['संभावित ग्राहक', 'पूछताछ', 'लीड से ग्राहक बनाना'],
      guide: {
        steps: [
          '“बिक्री” में “सेल्स लीड”, फिर “सभी लीड” खोलें।',
          '“लीड जोड़ें” चुनकर नाम और स्रोत लिखें।',
          'लीड खोलकर कॉल दर्ज करें और फ़ॉलो-अप तय करें।',
          'वे मान जाएँ तो “जीती”: make customer चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.leads.followUps',
    category: 'sales',
    route: '/leads/follow-ups',
    allOf: ['crm.view'],
    featureGate: 'crm',
    related: ['web.leads.list'],
    en: {
      title: 'Lead follow-ups',
      description: 'Calls and visits promised to leads, late ones first.',
      synonyms: ['call back list', 'follow up reminder', 'leads to call'],
      guide: {
        steps: [
          'Open Sales, then Sales leads.',
          'Choose Follow-ups.',
          'Call the lead and choose Done.',
        ],
      },
    },
    hi: {
      title: 'लीड फ़ॉलो-अप',
      description: 'लीड से किए वादे वाले कॉल और मुलाकातें, देर वाली पहले।',
      synonyms: ['कॉल बैक सूची', 'किसे कॉल करना है'],
      guide: {
        steps: [
          '“बिक्री” में “सेल्स लीड” खोलें।',
          '“फ़ॉलो-अप” चुनें।',
          'लीड को कॉल करें और “हो गया” चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.leads.report',
    category: 'sales',
    route: '/leads/report',
    allOf: ['crm.view'],
    featureGate: 'crm',
    related: ['web.leads.list'],
    en: {
      title: 'Lead results',
      description: 'How many leads were won or lost, by source and by person, and why.',
      synonyms: ['conversion rate', 'win rate', 'lead source report', 'lost reasons', 'sales funnel'],
      guide: {
        steps: [
          'Open Sales, then Sales leads.',
          'Choose Results.',
          'Set the dates to compare periods.',
        ],
      },
    },
    hi: {
      title: 'लीड के नतीजे',
      description: 'कितनी लीड जीती या हारी, स्रोत और व्यक्ति के हिसाब से, और क्यों।',
      synonyms: ['जीत की दर', 'लीड रिपोर्ट'],
      guide: {
        steps: [
          '“बिक्री” में “सेल्स लीड” खोलें।',
          '“नतीजे” चुनें।',
          'तारीखें बदलकर तुलना करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.leads.stages',
    category: 'sales',
    route: '/leads/stages',
    allOf: ['crm.view'],
    featureGate: 'crm',
    related: ['web.leads.board'],
    en: {
      title: 'Lead stages',
      description: 'The steps a lead goes through before it is won or lost.',
      synonyms: ['pipeline stages', 'rename stage', 'customise pipeline'],
      guide: {
        steps: [
          'Open Sales, then Sales leads.',
          'Choose Stages.',
          'Add a stage or select one to rename or reorder it.',
        ],
      },
    },
    hi: {
      title: 'लीड के चरण बदलना',
      description: 'जीत या हार से पहले लीड किन चरणों से गुज़रती है।',
      synonyms: ['चरण का नाम', 'नया चरण'],
      guide: {
        steps: [
          '“बिक्री” में “सेल्स लीड” खोलें।',
          '“चरण” चुनें।',
          'नया चरण जोड़ें या किसी को चुनकर बदलें।',
        ],
      },
    },
  }),
];
