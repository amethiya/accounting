import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const VIEW = ['expenses.view'];
const CREATE = ['expenses.view', 'expenses.create'];
const REVIEW_TIP_EN = 'If your company sends documents for review, Post becomes Submit for review.';
const REVIEW_TIP_HI = 'अगर आपकी कंपनी में समीक्षा चालू है तो Post की जगह Submit for review दिखता है।';

export const expensesEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.expenses.list',
    category: 'expenses',
    route: '/expenses/list',
    allOf: VIEW,
    related: ['web.expenses.create', 'web.expenses.receipts', 'web.expenses.categories'],
    en: {
      title: 'Expenses',
      description: 'Everyday business expenses with vendor, category, GST and status.',
      synonyms: ['expense list', 'expenses register', 'business expenses', 'kharcha list', 'spending list', 'expense vouchers', 'expense register'],
      guide: {
        steps: [
          'Open Expenses from the left menu. The Expenses tab is the list.',
          'Search by number, vendor or bill no., or use the filters.',
          'Open an expense to view, edit a draft, post or cancel it.',
          'Choose Record expense to add a new one.',
        ],
        tips: ['Drafts show Numbered on approval until they are posted.', 'The Page total row sums only what is shown on this page.'],
      },
    },
    hi: {
      title: 'खर्चे',
      description: 'रोज़ के व्यावसायिक खर्चे, वेंडर, श्रेणी, GST और स्थिति के साथ।',
      synonyms: ['खर्चे', 'खर्च सूची', 'kharcha', 'expense list', 'kharche ki list'],
      guide: {
        steps: [
          'बाएँ मेन्यू से Expenses खोलें। Expenses टैब ही सूची है।',
          'नंबर, वेंडर या बिल नंबर से सर्च करें, या फ़िल्टर लगाएँ।',
          'खर्चा खोलकर देखें, ड्राफ़्ट बदलें, Post करें या रद्द करें।',
          'नया जोड़ने के लिए Record expense दबाएँ।',
        ],
        tips: ['ड्राफ़्ट पर पोस्ट होने तक Numbered on approval दिखता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.expenses.create',
    kind: 'action',
    category: 'expenses',
    route: '/expenses/new',
    allOf: CREATE,
    suggested: true,
    related: ['web.expenses.list', 'web.expenses.receipts'],
    en: {
      title: 'Record expense',
      description: 'Enter an expense: date, how you paid, the vendor, then category, amount and GST per line.',
      synonyms: ['new expense', 'add expense', 'enter expense', 'create expense', 'book expense', 'record spending', 'expense entry', 'kharcha likho'],
      guide: {
        steps: [
          'Choose Record expense on the Expenses tab, or Create then Record expense on Home.',
          'Set the Expense date and choose Paid or On credit. If paid, pick the cash or bank account in Paid from.',
          'Pick the Supplier, or type a Vendor name. Add the Vendor GSTIN if they have one.',
          'In the lines, choose the Category, then enter the Amount and GST. Tick Credit (ITC) where you can claim it.',
          'Choose Save draft, or Save and post to enter it in the books.',
        ],
        tips: ['Amounts include GST turns tax-inclusive entry on.', 'Reverse charge can be set per line.', 'A category with no expense ledger is flagged; fix it in Masters.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'खर्चा दर्ज करें',
      description: 'खर्चा दर्ज करें: तारीख, भुगतान का तरीका, वेंडर, फिर हर लाइन में श्रेणी, रकम और GST।',
      synonyms: ['नया खर्चा', 'खर्चा लिखो', 'kharcha likho', 'kharcha daalo', 'naya expense', 'expense entry karo'],
      guide: {
        steps: [
          'Expenses टैब पर Record expense दबाएँ, या Home पर Create में Record expense चुनें।',
          'Expense date तय करें और Paid या On credit चुनें। Paid हो तो Paid from में नकद या बैंक खाता चुनें।',
          'Supplier चुनें, या Vendor का नाम लिखें। GSTIN हो तो Vendor GSTIN भरें।',
          'लाइनों में Category चुनें, फिर Amount और GST भरें। जहाँ क्लेम हो सके वहाँ Credit (ITC) टिक करें।',
          'Save draft दबाएँ, या बही में चढ़ाने के लिए Save and post।',
        ],
        tips: ['Amounts include GST चालू करने पर रकम टैक्स सहित मानी जाती है।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.expenses.receipts',
    category: 'expenses',
    route: '/expenses/receipts',
    allOf: VIEW,
    related: ['web.expenses.create', 'web.expenses.list'],
    en: {
      title: 'Receipts inbox',
      description: 'Scan or upload receipt photos and turn each one into an expense. Receipts are shared with everyone who can view expenses.',
      synonyms: ['receipt photo', 'scan receipt', 'bill photo', 'receipts inbox', 'upload receipt', 'receipt scanner', 'expense receipts', 'team receipts', 'receipts uploaded by staff'],
      guide: {
        steps: [
          'Open Expenses from the left menu, then the Receipts tab.',
          'Choose Upload receipt, or drop a file onto the page.',
          'Wait for the receipt to be read. The Read vendor and Read total columns fill in.',
          'Choose Create expense on the receipt to start an expense from it.',
          'Use the Not used yet filter to see receipts still waiting.',
          'Every receipt shows who uploaded it. Use the Uploaded by filter to see only yours or one teammate\'s.',
        ],
        tips: ['Read values are suggestions. Check them before you save.', 'Switch between Cards and List with View as.', 'You can remove your own receipts. Removing someone else\'s needs approval rights.'],
      },
    },
    hi: {
      title: 'रसीद इनबॉक्स',
      description: 'रसीद की फ़ोटो स्कैन या अपलोड करें और हर एक को खर्चे में बदलें। रसीदें खर्चे देख सकने वाले सभी लोगों को दिखती हैं।',
      synonyms: ['रसीद इनबॉक्स', 'रसीद फ़ोटो', 'receipt photo', 'bill ki photo', 'receipt scan karo', 'receipt upload', 'सबकी रसीदें'],
      guide: {
        steps: [
          'बाएँ मेन्यू से Expenses खोलें, फिर Receipts टैब।',
          'Upload receipt दबाएँ, या फ़ाइल पेज पर छोड़ें।',
          'रसीद पढ़े जाने तक रुकें। Read vendor और Read total कॉलम भर जाते हैं।',
          'रसीद पर Create expense दबाकर उससे खर्चा शुरू करें।',
          'जो रसीदें बाकी हैं उन्हें Not used yet फ़िल्टर से देखें।',
          'हर रसीद पर अपलोड करने वाले का नाम दिखता है। सिर्फ़ अपनी या किसी साथी की रसीदें देखने के लिए Uploaded by फ़िल्टर लगाएँ।',
        ],
        tips: ['पढ़े गए मान सुझाव हैं। सेव से पहले जाँचें।'],
      },
    },
  }),
  webEntry({
    id: 'web.expenses.recurring',
    category: 'expenses',
    route: '/expenses/recurring',
    allOf: VIEW,
    featureGate: 'recurring_expenses',
    related: ['web.expenses.recurring.create', 'web.expenses.list'],
    en: {
      title: 'Recurring expenses',
      description: 'Rent, internet and subscriptions set up once, with a draft ready each month.',
      synonyms: ['repeat expenses', 'monthly expenses', 'subscription expenses', 'scheduled expenses', 'rent expense schedule', 'automatic expenses'],
      guide: {
        steps: [
          'Open Expenses from the left menu, then the Recurring tab.',
          'Search by name to find a schedule.',
          'Check Next run to see when the next draft appears.',
          'Open a schedule to change it, or choose New recurring expense to add one.',
        ],
        tips: ['The generated draft still needs you to review and post it.'],
      },
    },
    hi: {
      title: 'आवर्ती खर्चे',
      description: 'किराया, इंटरनेट और सब्सक्रिप्शन एक बार सेट करें; हर महीने ड्राफ़्ट तैयार मिलता है।',
      synonyms: ['आवर्ती खर्चे', 'हर महीने का खर्चा', 'recurring expense list', 'monthly kharcha', 'repeat kharcha'],
      guide: {
        steps: [
          'बाएँ मेन्यू से Expenses खोलें, फिर Recurring टैब।',
          'शेड्यूल खोजने के लिए नाम से सर्च करें।',
          'Next run देखें कि अगला ड्राफ़्ट कब बनेगा।',
          'शेड्यूल खोलकर बदलें, या नया जोड़ने के लिए New recurring expense दबाएँ।',
        ],
        tips: ['बने हुए ड्राफ़्ट को जाँचकर Post आपको ही करना है।'],
      },
    },
  }),
  webEntry({
    id: 'web.expenses.recurring.create',
    kind: 'action',
    category: 'expenses',
    route: '/expenses/recurring/new',
    allOf: CREATE,
    featureGate: 'recurring_expenses',
    related: ['web.expenses.recurring'],
    en: {
      title: 'New recurring expense',
      description: 'Set up rent, an internet bill or a subscription once and find a draft each month.',
      synonyms: ['create recurring expense', 'set up repeat expense', 'schedule expense', 'automate expense', 'add monthly expense'],
      guide: {
        steps: [
          'Choose New recurring expense on the Recurring tab.',
          'Name the schedule and pick the vendor and how it is paid.',
          'Set Repeat every (a number and a unit), the Day of the month, the Start date and when it Ends.',
          'Add the category, amount and GST lines.',
          'Save it. A draft expense is generated on each due date.',
        ],
        tips: ['Generated expenses are drafts. Review and post them as usual.'],
      },
    },
    hi: {
      title: 'नया आवर्ती खर्चा',
      description: 'किराया, इंटरनेट बिल या सब्सक्रिप्शन एक बार सेट करें और हर महीने ड्राफ़्ट पाएँ।',
      synonyms: ['आवर्ती खर्चा बनाओ', 'recurring expense banao', 'monthly kharcha set karo', 'repeat kharcha banao'],
      guide: {
        steps: [
          'Recurring टैब पर New recurring expense दबाएँ।',
          'शेड्यूल का नाम दें और वेंडर व भुगतान का तरीका चुनें।',
          'Repeat every (संख्या और इकाई), Day of the month, Start date और Ends तय करें।',
          'श्रेणी, रकम और GST की लाइनें जोड़ें।',
          'सेव करें। हर देय तारीख पर ड्राफ़्ट खर्चा बनता है।',
        ],
        tips: ['बने खर्चे ड्राफ़्ट होते हैं। उन्हें सामान्य तरह जाँचकर Post करें।'],
      },
    },
  }),

  {
    id: 'web.expenses.reimbursementClaims',
    portal: 'web',
    kind: 'screen',
    category: 'expenses',
    status: 'planned',
    route: null,
    mode: 'company',
    allOf: VIEW,
    interimFeatureId: 'web.expenses.create',
    related: ['web.expenses.create'],
    text: {
      en: {
        title: 'Employee reimbursement claims',
        description: 'Staff claims for money they spent from their own pocket, with approval and payout.',
        synonyms: [
          'reimbursement',
          'expense claim',
          'staff claim',
          'claim my expenses',
          'out of pocket expenses',
          'employee paid',
          'pay back staff',
          'petty cash claim',
        ],
        plannedNote:
          'Claims with approval and payout arrive with Payroll. Today: add the employee as a supplier in Masters, record the expense as unpaid (on credit) to them, then pay them from Banking › Payments.',
        guide: {
          steps: [
            'Open Masters and add the employee as a supplier.',
            'Record expense: choose On credit and pick that supplier.',
            'Post the expense so it shows as payable to the employee.',
            'Open Banking, choose Payments, and pay the employee against that expense.',
          ],
        },
      },
      hi: {
        title: 'कर्मचारी प्रतिपूर्ति दावे',
        description: 'कर्मचारियों के अपनी जेब से किए खर्च का दावा, मंज़ूरी और भुगतान के साथ।',
        synonyms: ['प्रतिपूर्ति', 'खर्च का दावा', 'reimbursement claim', 'staff ka kharcha'],
        plannedNote:
          'मंज़ूरी और भुगतान वाले दावे पेरोल के साथ आएँगे। आज के लिए: Masters में कर्मचारी को सप्लायर के रूप में जोड़ें, खर्चा उधार (On credit) दर्ज करें, फिर Banking › Payments से उसे भुगतान करें।',
        guide: {
          steps: [
            'Masters खोलें और कर्मचारी को सप्लायर के रूप में जोड़ें।',
            'Record expense में On credit चुनें और वही सप्लायर चुनें।',
            'खर्चा Post करें ताकि वह कर्मचारी को देय दिखे।',
            'Banking खोलें, Payments चुनें और उस खर्चे के सामने कर्मचारी को भुगतान करें।',
          ],
        },
      },
    },
  },
];
