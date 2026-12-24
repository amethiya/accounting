import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const jobWorkEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.job_work.orders',
    category: 'inventory',
    route: '/job-work/orders',
    allOf: ['manufacturing.view'],
    featureGate: 'job_work',
    related: ['web.job_work.out', 'web.job_work.register'],
    en: {
      title: 'Job work',
      description: 'Send material to a workshop, or work on a customer’s material, and record what comes back.',
      synonyms: ['job worker', 'outsourcing', 'send material', 'subcontract', 'job work challan', 'delivery challan for job work', 'customer material', 'processing work'],
      guide: {
        steps: [
          'Turn on Job work and Inventory under Settings, Features.',
          'Open Inventory, then Job work, and choose New job.',
          'Pick the workshop or customer, what is made, and the material.',
          'Choose Send material or Receive material, and print the challan.',
          'When work is done, record the finished goods and anything lost.',
        ],
        tips: ['Enter the workshop’s bill under Purchases, and your own work charge under Sales, as usual.'],
      },
    },
    hi: {
      title: 'जॉब वर्क',
      description: 'वर्कशॉप को माल भेजें या ग्राहक के माल पर काम करें, और क्या लौटा दर्ज करें।',
      synonyms: ['जॉब वर्कर', 'बाहर से काम', 'माल भेजना', 'जॉब वर्क चालान'],
      guide: {
        steps: [
          '“सेटिंग”, “सुविधाएँ” में “जॉब वर्क” और “इन्वेंटरी” चालू करें।',
          '“इन्वेंटरी” में “जॉब वर्क” खोलें और “नई जॉब” चुनें।',
          'वर्कशॉप या ग्राहक, क्या बनेगा और माल चुनें।',
          '“माल भेजें” या “माल लें” चुनें और चालान प्रिंट करें।',
          'काम पूरा होने पर तैयार माल और खोया माल दर्ज करें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.job_work.out',
    category: 'inventory',
    route: '/job-work/out',
    allOf: ['manufacturing.view'],
    featureGate: 'job_work',
    related: ['web.job_work.orders'],
    en: {
      title: 'Job work goods still out',
      description: 'Material with workshops or customers’ material with you, and the day it is due back.',
      synonyms: ['pending with job worker', 'material with workshop', 'one year limit', 'job work due date', 'goods not returned'],
      guide: {
        steps: ['Open Inventory, then Job work.', 'Choose Still out.', 'Switch between With workshops and With you.', 'Choose a row to open its job.'],
      },
    },
    hi: {
      title: 'जॉब वर्क का बाहर माल',
      description: 'वर्कशॉप के पास आपका माल या आपके पास ग्राहक का माल, और लौटने की तारीख।',
      synonyms: ['जॉब वर्कर के पास माल', 'वापस नहीं आया माल'],
      guide: {
        steps: ['“इन्वेंटरी” में “जॉब वर्क” खोलें।', '“अभी बाहर” चुनें।', '“वर्कशॉप के पास” और “आपके पास” में बदलें।', 'जॉब खोलने के लिए लाइन चुनें।'],
      },
    },
  }),
  webEntry({
    id: 'web.job_work.register',
    category: 'inventory',
    route: '/job-work/register',
    allOf: ['manufacturing.view'],
    featureGate: 'job_work',
    related: ['web.job_work.orders'],
    en: {
      title: 'Job work register',
      description: 'Every movement of job work goods in a period, with challan numbers and losses.',
      synonyms: ['job work report', 'challan register', 'itc-04 details', 'material movement'],
      guide: { steps: ['Open Inventory, then Job work.', 'Choose Register.', 'Pick the kind of job and the dates.'] },
    },
    hi: {
      title: 'जॉब वर्क रजिस्टर',
      description: 'किसी अवधि में जॉब वर्क के माल की हर हलचल, चालान नंबर और नुकसान के साथ।',
      synonyms: ['जॉब वर्क रिपोर्ट', 'चालान रजिस्टर'],
      guide: { steps: ['“इन्वेंटरी” में “जॉब वर्क” खोलें।', '“रजिस्टर” चुनें।', 'जॉब का प्रकार और तारीखें चुनें।'] },
    },
  }),
];
