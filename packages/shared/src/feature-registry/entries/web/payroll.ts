import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const payrollEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.payroll.runs',
    category: 'payroll',
    route: '/payroll/runs',
    allOf: ['payroll.view'],
    featureGate: 'payroll',
    related: ['web.payroll.employees', 'web.payroll.settings'],
    en: {
      title: 'Pay runs',
      description: 'Monthly salaries with PF, ESI and tax worked out, ready to approve and pay.',
      synonyms: ['salary processing', 'payslip', 'pay salary', 'monthly wages', 'salary slip'],
      guide: {
        steps: [
          'Turn on Payroll under Settings, Features.',
          'Open Payroll, then Pay runs.',
          'Choose Start a pay run and pick the month.',
          'Correct any payslip: unpaid days, bonus or an advance.',
          'Choose Approve, then record each payment.',
        ],
        tips: ['Open a payslip and choose Print to hand it over.'],
      },
    },
    hi: {
      title: 'वेतन रन',
      description: 'PF, ESI और टैक्स के साथ मासिक वेतन, मंज़ूरी और भुगतान के लिए तैयार।',
      synonyms: ['सैलरी बनाना', 'सैलरी स्लिप', 'वेतन देना'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “वेतन” चालू करें।',
          '“वेतन” में “वेतन रन” खोलें।',
          '“वेतन रन शुरू करें” चुनकर महीना चुनें।',
          'पर्ची सुधारें: बिना वेतन के दिन, बोनस या एडवांस।',
          '“मंज़ूर करें” चुनें, फिर हर भुगतान दर्ज करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.payroll.employees',
    category: 'payroll',
    route: '/payroll/employees',
    allOf: ['payroll.view'],
    featureGate: 'payroll',
    related: ['web.payroll.runs'],
    en: {
      title: 'Employees',
      description: 'People on your payroll, their pay, bank account, PF and ESI details.',
      synonyms: ['staff list', 'salary structure', 'salary hike', 'uan number'],
      guide: {
        steps: [
          'Open Payroll, then Employees.',
          'Choose Add employee and fill in the details.',
          'Open the person and choose Set pay.',
          'For a raise, set the new pay with the date it starts.',
        ],
      },
    },
    hi: {
      title: 'कर्मचारी',
      description: 'वेतन पाने वाले लोग, उनका वेतन, बैंक खाता, PF और ESI ब्योरा।',
      synonyms: ['स्टाफ सूची', 'वेतन बढ़ाना'],
      guide: {
        steps: [
          '“वेतन” में “कर्मचारी” खोलें।',
          '“कर्मचारी जोड़ें” चुनकर ब्योरा भरें।',
          'व्यक्ति को खोलकर “वेतन तय करें” चुनें।',
          'वेतन बढ़ने पर नई रकम और तारीख लिखें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.payroll.report',
    category: 'payroll',
    route: '/payroll/report',
    allOf: ['payroll.view'],
    featureGate: 'payroll',
    related: ['web.payroll.runs'],
    en: {
      title: 'Salary totals by person',
      description: 'What each person earned and what was taken off over any months.',
      synonyms: ['salary register', 'yearly salary', 'form 16 figures', 'salary report'],
      guide: {
        steps: [
          'Open Payroll, then Pay runs.',
          'Choose Totals by person.',
          'Pick the first and last month.',
        ],
      },
    },
    hi: {
      title: 'व्यक्ति के हिसाब से वेतन',
      description: 'चुने महीनों में हर व्यक्ति की कमाई और कटौती।',
      synonyms: ['साल भर का वेतन', 'वेतन रिपोर्ट'],
      guide: {
        steps: [
          '“वेतन” में “वेतन रन” खोलें।',
          '“व्यक्ति के हिसाब से” चुनें।',
          'पहला और आखिरी महीना चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.payroll.settings',
    category: 'payroll',
    route: '/payroll/settings',
    allOf: ['payroll.view'],
    featureGate: 'payroll',
    related: ['web.payroll.runs'],
    en: {
      title: 'Payroll rules',
      description: 'Which pay counts for PF and ESI, your registration numbers, and the legal rates.',
      synonyms: ['pf rate', 'esi rate', 'pf limit', 'epf settings', 'labour code wages'],
      guide: {
        steps: [
          'Open Payroll, then Pay runs.',
          'Choose Rules.',
          'Pick which pay counts and save.',
        ],
      },
    },
    hi: {
      title: 'वेतन के नियम',
      description: 'PF और ESI के लिए कौन सा वेतन गिना जाए, पंजीकरण नंबर और कानूनी दरें।',
      synonyms: ['पीएफ दर', 'ईएसआई दर'],
      guide: {
        steps: [
          '“वेतन” में “वेतन रन” खोलें।',
          '“नियम” चुनें।',
          'कौन सा वेतन गिना जाए, चुनकर सेव करें।',
        ],
      },
    },
  }),
];
