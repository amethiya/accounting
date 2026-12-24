import type { FeatureCategoryId, FeatureLanguage, FeaturePortal } from './types.js';

export interface FeatureCategory {
  id: FeatureCategoryId;
  portal: FeaturePortal;
  order: number;
  label: Record<FeatureLanguage, string>;
  description: Record<FeatureLanguage, string>;
}

export const FEATURE_CATEGORIES: readonly FeatureCategory[] = [
  { id: 'home', portal: 'web', order: 1, label: { en: 'Home', hi: 'होम' }, description: { en: 'Your dashboard and what needs attention today.', hi: 'आपका डैशबोर्ड और आज जिन पर ध्यान देना है।' } },
  { id: 'sales', portal: 'web', order: 2, label: { en: 'Sales', hi: 'बिक्री' }, description: { en: 'Quotations, invoices, receipts and credit notes.', hi: 'कोटेशन, इनवॉइस, रसीदें और क्रेडिट नोट।' } },
  { id: 'purchases', portal: 'web', order: 3, label: { en: 'Purchases', hi: 'खरीद' }, description: { en: 'Purchase orders, bills, payments and debit notes.', hi: 'खरीद ऑर्डर, बिल, भुगतान और डेबिट नोट।' } },
  { id: 'expenses', portal: 'web', order: 4, label: { en: 'Expenses', hi: 'खर्चे' }, description: { en: 'Record and review day-to-day business expenses.', hi: 'रोज़ के व्यावसायिक खर्चे दर्ज करें और देखें।' } },
  { id: 'banking', portal: 'web', order: 5, label: { en: 'Banking', hi: 'बैंकिंग' }, description: { en: 'Bank accounts, statements and reconciliation.', hi: 'बैंक खाते, स्टेटमेंट और मिलान।' } },
  { id: 'inventory', portal: 'web', order: 6, label: { en: 'Inventory', hi: 'इन्वेंटरी' }, description: { en: 'Items, stock, godowns and adjustments.', hi: 'आइटम, स्टॉक, गोदाम और समायोजन।' } },
  { id: 'accounting', portal: 'web', order: 7, label: { en: 'Accounting', hi: 'लेखा' }, description: { en: 'Chart of accounts, journals, ledgers and parties.', hi: 'खातों की सूची, जर्नल, खाता-बही और पार्टियाँ।' } },
  { id: 'reports', portal: 'web', order: 8, label: { en: 'Reports', hi: 'रिपोर्ट' }, description: { en: 'Financial statements, registers and outstanding reports.', hi: 'वित्तीय विवरण, रजिस्टर और बकाया रिपोर्ट।' } },
  { id: 'gst', portal: 'web', order: 9, label: { en: 'GST', hi: 'जीएसटी' }, description: { en: 'GST working figures and tax settings.', hi: 'जीएसटी की कार्य-तालिकाएँ और कर सेटिंग।' } },
  { id: 'practice', portal: 'web', order: 10, label: { en: 'Practice', hi: 'प्रैक्टिस' }, description: { en: 'Client companies, reviews and approvals for accountants.', hi: 'अकाउंटेंट के लिए क्लाइंट कंपनियाँ, समीक्षा और अनुमोदन।' } },
  { id: 'settings', portal: 'web', order: 11, label: { en: 'Settings', hi: 'सेटिंग' }, description: { en: 'Company, users, roles and preferences.', hi: 'कंपनी, उपयोगकर्ता, भूमिकाएँ और पसंद।' } },
  { id: 'help', portal: 'web', order: 12, label: { en: 'Help', hi: 'सहायता' }, description: { en: 'Find features and learn how to use them.', hi: 'सुविधाएँ खोजें और उनका उपयोग सीखें।' } },
  { id: 'payroll', portal: 'web', order: 13, label: { en: 'Payroll', hi: 'वेतन' }, description: { en: 'Employees, salaries, PF, ESI and payslips.', hi: 'कर्मचारी, वेतन, PF, ESI और वेतन पर्ची।' } },
  { id: 'overview', portal: 'admin', order: 1, label: { en: 'Overview', hi: 'अवलोकन' }, description: { en: 'Platform health and module status.', hi: 'प्लेटफ़ॉर्म की स्थिति और मॉड्यूल की प्रगति।' } },
  { id: 'customers', portal: 'admin', order: 2, label: { en: 'Customers', hi: 'ग्राहक' }, description: { en: 'Accounting firms, businesses, their people and what they use.', hi: 'अकाउंटिंग फर्म, बिज़नेस, उनके लोग और वे क्या इस्तेमाल करते हैं।' } },
  { id: 'commercial', portal: 'admin', order: 3, label: { en: 'Commercial', hi: 'व्यावसायिक' }, description: { en: 'Plans, subscriptions and partners.', hi: 'प्लान, सदस्यताएँ और पार्टनर।' } },
  { id: 'brand', portal: 'admin', order: 4, label: { en: 'Brand', hi: 'ब्रांड' }, description: { en: 'Logo, colours and white-label look.', hi: 'लोगो, रंग और व्हाइट-लेबल रूप।' } },
  { id: 'platform', portal: 'admin', order: 5, label: { en: 'Platform', hi: 'प्लेटफ़ॉर्म' }, description: { en: 'Platform staff and the audit trail.', hi: 'प्लेटफ़ॉर्म स्टाफ और ऑडिट ट्रेल।' } },
  { id: 'help', portal: 'admin', order: 6, label: { en: 'Help', hi: 'सहायता' }, description: { en: 'Find features and learn how to use them.', hi: 'सुविधाएँ खोजें और उनका उपयोग सीखें।' } },
];

export function categoryOrder(portal: FeaturePortal, id: FeatureCategoryId): number {
  return FEATURE_CATEGORIES.find((c) => c.portal === portal && c.id === id)?.order ?? 999;
}
