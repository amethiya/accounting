import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const loansEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.loans.list',
    category: 'banking',
    route: '/loans/list',
    allOf: ['loans.view'],
    featureGate: 'loans',
    related: ['web.loans.due', 'web.loans.interest'],
    en: {
      title: 'Loans',
      description: 'Loans you have taken, with monthly instalments, payments and the balance left.',
      synonyms: ['emi', 'term loan', 'bank loan', 'emi calculator', 'loan repayment', 'prepay a loan'],
      guide: {
        steps: [
          'Turn on Loans under Settings, Features.',
          'Open Banking, then Loans.',
          'Choose Add loan and enter the amount, interest and number of months.',
          'Open the loan and choose Pay instalment each month.',
        ],
        tips: ['The split between interest and principal is worked out for you.'],
      },
    },
    hi: {
      title: 'लोन',
      description: 'आपके लिए लोन, मासिक किस्तें, भुगतान और बाकी रकम।',
      synonyms: ['ईएमआई', 'बैंक लोन', 'किस्त भरना'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “लोन” चालू करें।',
          '“बैंकिंग” में “लोन” खोलें।',
          '“लोन जोड़ें” चुनकर रकम, ब्याज और महीने लिखें।',
          'लोन खोलें और हर महीने “किस्त दें” चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.loans.due',
    category: 'banking',
    route: '/loans/due',
    allOf: ['loans.view'],
    featureGate: 'loans',
    related: ['web.loans.list'],
    en: {
      title: 'Loan instalments due',
      description: 'Overdue loan instalments and the ones due in the next 30 days.',
      synonyms: ['emi due', 'emi calendar', 'overdue emi', 'upcoming emi'],
      guide: {
        steps: [
          'Open Banking, then Loans.',
          'Choose Due soon.',
          'Select an instalment to open its loan and pay it.',
        ],
      },
    },
    hi: {
      title: 'देय लोन किस्तें',
      description: 'बकाया किस्तें और अगले 30 दिन में देय किस्तें।',
      synonyms: ['ईएमआई कब है', 'बकाया ईएमआई'],
      guide: {
        steps: [
          '“बैंकिंग” में “लोन” खोलें।',
          '“जल्द देय” चुनें।',
          'किस्त चुनकर उसका लोन खोलें और भुगतान करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.loans.interest',
    category: 'banking',
    route: '/loans/interest',
    allOf: ['loans.view'],
    featureGate: 'loans',
    related: ['web.loans.list'],
    en: {
      title: 'Loan interest by year',
      description: 'Interest and principal paid on each loan in a financial year.',
      synonyms: ['interest paid certificate', 'loan interest for tax', 'interest deduction'],
      guide: {
        steps: [
          'Open Banking, then Loans.',
          'Choose Interest by year.',
          'Pick the year to see what was paid on each loan.',
        ],
      },
    },
    hi: {
      title: 'साल का लोन ब्याज',
      description: 'एक वित्तीय वर्ष में हर लोन पर दिया ब्याज और मूलधन।',
      synonyms: ['ब्याज प्रमाणपत्र', 'टैक्स के लिए ब्याज'],
      guide: {
        steps: [
          '“बैंकिंग” में “लोन” खोलें।',
          '“साल का ब्याज” चुनें।',
          'साल चुनकर हर लोन का भुगतान देखें।',
        ],
      },
    },
  }),
];
