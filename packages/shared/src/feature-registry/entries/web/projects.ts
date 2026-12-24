import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const projectsEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.projects.list',
    category: 'sales',
    route: '/projects/list',
    allOf: ['projects.view'],
    featureGate: 'projects',
    related: ['web.projects.time', 'web.projects.profit'],
    en: {
      title: 'Projects',
      description: 'Jobs for your customers, with their bills, time, plan and invoices in one place.',
      synonyms: ['job costing', 'job work order', 'project budget', 'contract job', 'site costing'],
      guide: {
        steps: [
          'Turn on Job costing under Settings, Features.',
          'Open Sales, then Projects.',
          'Choose Add project and enter the customer and plan.',
          'Open it and add bills and expenses from the books.',
          'Choose Make an invoice to bill the customer.',
        ],
      },
    },
    hi: {
      title: 'प्रोजेक्ट',
      description: 'ग्राहकों के काम, उनके बिल, समय, योजना और इनवॉइस एक जगह।',
      synonyms: ['जॉब कॉस्टिंग', 'साइट का खर्च'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “प्रोजेक्ट लागत” चालू करें।',
          '“बिक्री” में “प्रोजेक्ट” खोलें।',
          '“प्रोजेक्ट जोड़ें” चुनकर ग्राहक और योजना लिखें।',
          'उसे खोलकर किताबों से बिल और खर्च जोड़ें।',
          'ग्राहक को बिल करने के लिए “इनवॉइस बनाएँ” चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.projects.time',
    category: 'sales',
    route: '/projects/time',
    allOf: ['projects.view'],
    featureGate: 'projects',
    related: ['web.projects.list', 'web.projects.people'],
    en: {
      title: 'Project time',
      description: 'Hours worked on each project, and which of them are still to be billed.',
      synonyms: ['timesheet', 'log hours', 'billable hours', 'time tracking'],
      guide: {
        steps: [
          'Open Sales, then Projects.',
          'Choose Time, then Log time.',
          'Pick the project and person and enter the hours.',
        ],
      },
    },
    hi: {
      title: 'प्रोजेक्ट का समय',
      description: 'हर प्रोजेक्ट पर लगे घंटे, और किनका बिल बाकी है।',
      synonyms: ['टाइमशीट', 'घंटे दर्ज करना'],
      guide: {
        steps: [
          '“बिक्री” में “प्रोजेक्ट” खोलें।',
          '“समय” चुनें, फिर “समय दर्ज करें”।',
          'प्रोजेक्ट और व्यक्ति चुनकर घंटे लिखें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.projects.people',
    category: 'sales',
    route: '/projects/people',
    allOf: ['projects.view'],
    featureGate: 'projects',
    related: ['web.projects.time'],
    en: {
      title: 'Project people and rates',
      description: 'Who works on projects, what you charge for an hour, and what it costs you.',
      synonyms: ['hourly rate', 'rate card', 'labour rate'],
      guide: {
        steps: [
          'Open Sales, then Projects.',
          'Choose People and rates.',
          'Add a person with both hourly rates.',
        ],
      },
    },
    hi: {
      title: 'प्रोजेक्ट के लोग और दरें',
      description: 'प्रोजेक्ट पर कौन काम करता है, घंटे का चार्ज और आपका खर्च।',
      synonyms: ['घंटे की दर', 'मज़दूरी दर'],
      guide: {
        steps: [
          '“बिक्री” में “प्रोजेक्ट” खोलें।',
          '“लोग और दरें” चुनें।',
          'व्यक्ति को दोनों दरों के साथ जोड़ें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.projects.profit',
    category: 'sales',
    route: '/projects/profit',
    allOf: ['projects.view'],
    featureGate: 'projects',
    related: ['web.projects.list'],
    en: {
      title: 'Profit by project',
      description: 'Earned, spent and profit for every project, against what was planned.',
      synonyms: ['project p&l', 'job profitability', 'budget vs actual project', 'project margin'],
      guide: {
        steps: [
          'Open Sales, then Projects.',
          'Choose Profit by project.',
          'Select a project to see its entries.',
        ],
      },
    },
    hi: {
      title: 'प्रोजेक्ट का मुनाफ़ा',
      description: 'हर प्रोजेक्ट की कमाई, खर्च और मुनाफ़ा, योजना के मुकाबले।',
      synonyms: ['काम का मुनाफ़ा', 'प्रोजेक्ट मार्जिन'],
      guide: {
        steps: [
          '“बिक्री” में “प्रोजेक्ट” खोलें।',
          '“प्रोजेक्ट का मुनाफ़ा” चुनें।',
          'एंट्री देखने के लिए प्रोजेक्ट चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.projects.hours',
    category: 'sales',
    route: '/projects/hours',
    allOf: ['projects.view'],
    featureGate: 'projects',
    related: ['web.projects.time'],
    en: {
      title: 'Hours by person',
      description: 'Hours each person spent on each project between two dates.',
      synonyms: ['utilisation report', 'staff hours report', 'who worked on what'],
      guide: {
        steps: [
          'Open Sales, then Projects.',
          'Choose Hours by person.',
          'Set the dates.',
        ],
      },
    },
    hi: {
      title: 'व्यक्ति के घंटे',
      description: 'दो तारीखों के बीच हर व्यक्ति ने किस प्रोजेक्ट पर कितने घंटे दिए।',
      synonyms: ['स्टाफ के घंटे', 'किसने कितना काम किया'],
      guide: {
        steps: [
          '“बिक्री” में “प्रोजेक्ट” खोलें।',
          '“व्यक्ति के घंटे” चुनें।',
          'तारीखें चुनें।',
        ],
      },
    },
  }),
];
