import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const MV = ['masters.view'];
const NEW_EN = 'Deactivate a record instead of deleting it. Past documents keep working.';
const NEW_HI = 'रिकॉर्ड मिटाने की जगह “निष्क्रिय करें” चुनें। पुराने दस्तावेज़ वैसे ही रहते हैं।';

export const mastersEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.accounting.mastersHub',
    category: 'accounting',
    route: '/masters',
    allOf: MV,
    related: ['web.sales.customers', 'web.purchases.suppliers', 'web.inventory.items', 'web.accounting.ledgerMasters'],
    en: {
      title: 'Masters',
      description: 'One place for the lists the rest of the app uses: parties, items, ledgers, tax and banks.',
      synonyms: ['masters', 'all masters', 'master data', 'setup lists', 'reference data'],
      guide: {
        steps: [
          'Masters has no left-menu item. Find it by typing Masters in search, or open any list from its own section in the left menu.',
          'Each card is one list, grouped by Sales, Purchases, Inventory, Banking, Accounting and Expenses.',
          'The number on a card is how many active records it holds.',
          'Choose a card to open that list.',
        ],
        tips: ['You see only the lists you have permission for.'],
      },
    },
    hi: {
      title: 'मास्टर्स',
      description: 'बाकी ऐप में काम आने वाली सूचियाँ एक जगह: पार्टी, आइटम, लेजर, टैक्स और बैंक।',
      synonyms: ['मास्टर्स', 'सभी मास्टर', 'master data', 'masters list'],
      guide: {
        steps: [
          '“मास्टर” का बाएँ मेन्यू में अपना आइटम नहीं है। सर्च में “मास्टर” लिखकर खोलें, या बाएँ मेन्यू के अपने सेक्शन से कोई भी सूची खोलें।',
          'हर कार्ड एक सूची है, जो “बिक्री”, “खरीद”, “इन्वेंटरी”, “बैंकिंग”, “लेखा” और “खर्च” में बँटी है।',
          'कार्ड पर संख्या बताती है कि कितने सक्रिय रिकॉर्ड हैं।',
          'सूची खोलने के लिए कार्ड चुनें।',
        ],
        tips: ['सिर्फ़ वही सूचियाँ दिखती हैं जिनकी अनुमति आपको है।'],
      },
    },
  }),
  webEntry({
    id: 'web.sales.customers',
    category: 'sales',
    route: '/masters/customers',
    allOf: MV,
    related: ['web.sales.invoices', 'web.sales.invoice.create', 'web.reports.receivables'],
    en: {
      title: 'Customers',
      description: 'People and businesses you sell to: contact, GSTIN, credit terms and opening balance.',
      synonyms: ['customer list', 'debtors', 'sundry debtors', 'clients', 'buyers', 'party list customers', 'add customer', 'new customer', 'customer master'],
      guide: {
        steps: [
          'Open Sales, then Customers.',
          'Search by name, GSTIN or phone to find one.',
          'Choose New customer and fill the name, GSTIN, address and contact.',
          'Set payment terms and an opening balance if they owe you from before.',
          'Save. The customer can now be picked on invoices and receipts.',
        ],
        tips: ['The state fills in from the GSTIN.', NEW_EN],
      },
    },
    hi: {
      title: 'ग्राहक',
      description: 'जिन्हें आप बेचते हैं: संपर्क, GSTIN, उधार की शर्तें और शुरुआती शेष।',
      synonyms: ['ग्राहक', 'grahak', 'debtor', 'customer list', 'ग्राहक सूची'],
      guide: {
        steps: [
          '“बिक्री” खोलें, फिर “ग्राहक”।',
          'नाम, GSTIN या फ़ोन से खोजें।',
          '“नया ग्राहक” दबाकर नाम, GSTIN, पता और संपर्क भरें।',
          'पहले से बकाया हो तो भुगतान शर्तें और शुरुआती शेष डालें।',
          '“सहेजें” चुनें। अब इनवॉइस और रसीद में ग्राहक चुना जा सकता है।',
        ],
        tips: ['GSTIN से राज्य अपने आप भर जाता है।', NEW_HI],
      },
    },
  }),
  webEntry({
    id: 'web.purchases.suppliers',
    category: 'purchases',
    route: '/masters/suppliers',
    allOf: MV,
    related: ['web.purchases.bills', 'web.purchases.bill.create', 'web.banking.payments'],
    en: {
      title: 'Suppliers',
      description: 'People and businesses you buy from: contact, GSTIN, payment terms and opening balance.',
      synonyms: ['vendors', 'creditors', 'sundry creditors', 'supplier list', 'add supplier', 'vendor list', 'supplier master'],
      guide: {
        steps: [
          'Open Purchases, then Suppliers.',
          'Search by name, GSTIN or phone to find one.',
          'Choose New supplier and fill the name, GSTIN, address and contact.',
          'Set payment terms and an opening balance if you owe them from before.',
          'Save. The supplier can now be picked on bills and payments.',
        ],
        tips: ['The state fills in from the GSTIN.', NEW_EN],
      },
    },
    hi: {
      title: 'सप्लायर',
      description: 'जिनसे आप खरीदते हैं: संपर्क, GSTIN, भुगतान शर्तें और शुरुआती शेष।',
      synonyms: ['सप्लायर', 'विक्रेता', 'vendor', 'supplier list', 'सप्लायर सूची'],
      guide: {
        steps: [
          '“खरीद” खोलें, फिर “आपूर्तिकर्ता”।',
          'नाम, GSTIN या फ़ोन से खोजें।',
          '“नया आपूर्तिकर्ता” दबाकर नाम, GSTIN, पता और संपर्क भरें।',
          'पहले से देना हो तो भुगतान शर्तें और शुरुआती शेष डालें।',
          '“सहेजें” चुनें। अब बिल और भुगतान में सप्लायर चुना जा सकता है।',
        ],
        tips: ['GSTIN से राज्य अपने आप भर जाता है।', NEW_HI],
      },
    },
  }),
  webEntry({
    id: 'web.banking.bankAccounts',
    category: 'banking',
    route: '/masters/bank-accounts',
    allOf: MV,
    related: ['web.banking.reconciliation', 'web.statement.uploads', 'web.banking.receipts'],
    en: {
      title: 'Bank accounts',
      description: 'Your company bank accounts: name, account number, IFSC and opening balance.',
      synonyms: ['bank account list', 'add bank account', 'bank master', 'company bank', 'current account'],
      guide: {
        steps: [
          'Open Banking, then Bank accounts.',
          'Choose New bank account.',
          'Enter the account name, number, IFSC and bank.',
          'Enter the opening balance as on the books start date.',
          'Save. A ledger is created for it automatically.',
        ],
        tips: ['Choose which account prints on invoices in Settings, Printing.'],
      },
    },
    hi: {
      title: 'बैंक खाते',
      description: 'आपकी कंपनी के बैंक खाते: नाम, खाता नंबर, IFSC और शुरुआती शेष।',
      synonyms: ['बैंक खाते', 'bank khata', 'bank account list', 'बैंक खाता जोड़ो'],
      guide: {
        steps: [
          '“बैंकिंग” खोलें, फिर “बैंक खाते”।',
          '“नया बैंक खाता” दबाएँ।',
          'खाते का नाम, नंबर, IFSC और बैंक भरें।',
          'बही शुरू होने की तारीख का शुरुआती शेष डालें।',
          '“सहेजें” चुनें। उसका लेजर अपने आप बन जाता है।',
        ],
        tips: ['इनवॉइस पर कौन-सा खाता छपे, यह “सेटिंग” के “प्रिंटिंग” में चुनें।'],
      },
    },
  }),
  webEntry({
    id: 'web.expenses.categories',
    category: 'expenses',
    route: '/masters/expense-categories',
    allOf: MV,
    related: ['web.expenses.list', 'web.expenses.create'],
    en: {
      title: 'Expense categories',
      description: 'The heads you file expenses under, such as rent, travel and electricity.',
      synonyms: ['expense heads', 'expense types', 'add expense category', 'expense category list', 'kharcha heads'],
      guide: {
        steps: [
          'Open Expenses, then Expense categories.',
          'Choose New expense category.',
          'Enter a name and its default GST rate if it has one.',
          'Save. It now appears when you record an expense.',
        ],
        tips: [NEW_EN],
      },
    },
    hi: {
      title: 'खर्च श्रेणियाँ',
      description: 'वे शीर्ष जिनके तहत खर्चे दर्ज होते हैं, जैसे किराया, यात्रा और बिजली।',
      synonyms: ['खर्च श्रेणियाँ', 'kharcha category', 'expense heads', 'खर्च के प्रकार'],
      guide: {
        steps: [
          '“खर्च” खोलें, फिर “व्यय श्रेणियाँ”।',
          '“नई खर्च श्रेणी” दबाएँ।',
          'नाम और अगर हो तो उसकी डिफ़ॉल्ट GST दर भरें।',
          '“सहेजें” चुनें। खर्च दर्ज करते समय वह दिखने लगती है।',
        ],
        tips: [NEW_HI],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.ledgerGroups',
    category: 'accounting',
    route: '/masters/ledger-groups',
    allOf: MV,
    related: ['web.accounting.ledgerMasters', 'web.accounting.trialBalance'],
    en: {
      title: 'Chart of accounts',
      description: 'The chart of accounts as a tree: groups that ledgers sit under, such as assets and income.',
      synonyms: ['ledger groups', 'account groups', 'COA', 'groups', 'ledger group list', 'account heads groups'],
      guide: {
        steps: [
          'Open Accounting, then Chart of accounts.',
          'Expand a group to see what sits under it.',
          'Choose New ledger group and pick the parent group.',
          'Save. You can now put ledgers under it.',
        ],
        tips: ['System groups are locked. Only their name can change.'],
      },
    },
    hi: {
      title: 'चार्ट ऑफ़ अकाउंट्स',
      description: 'खातों की सूची पेड़ की तरह: वे समूह जिनके नीचे लेजर आते हैं, जैसे संपत्ति और आय।',
      synonyms: ['खातों की सूची', 'लेजर समूह', 'ledger groups', 'account groups', 'लेजर ग्रुप'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “खातों का चार्ट”।',
          'किसी समूह को खोलकर देखें कि उसके नीचे क्या है।',
          '“नया लेजर समूह” दबाएँ और पैरेंट समूह चुनें।',
          '“सहेजें” चुनें। अब उसके नीचे लेजर रखे जा सकते हैं।',
        ],
        tips: ['सिस्टम समूह बंद रहते हैं। सिर्फ़ नाम बदला जा सकता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.ledgerMasters',
    category: 'accounting',
    route: '/masters/ledgers',
    allOf: MV,
    related: ['web.accounting.ledgerGroups', 'web.accounting.ledgers', 'web.accounting.vouchers'],
    en: {
      title: 'Ledger masters',
      description: 'Create and manage the accounts you post to: name, group, nature and opening balance.',
      synonyms: ['ledger master', 'create ledger', 'account heads', 'accounts list', 'add ledger', 'new account', 'ledger list masters', 'depreciation ledger', 'non-cash expense'],
      guide: {
        steps: [
          'Open Accounting, then Ledger masters.',
          'Choose New ledger.',
          'Enter the name and pick the Ledger group it belongs to.',
          'Enter an opening balance if the account already has one.',
          'Save. It can now be used on vouchers.',
        ],
        tips: ['For a depreciation ledger under an expense group, tick Non-cash expense so the cash flow statement adds it back.', 'To see the entries on a ledger, choose View statement.', 'Customers, suppliers and banks get their ledger automatically.'],
      },
    },
    hi: {
      title: 'लेजर मास्टर',
      description: 'वे खाते बनाएँ और सँभालें जिनमें एंट्री होती है: नाम, समूह, प्रकृति और शुरुआती शेष।',
      synonyms: ['खाता', 'khata master', 'लेजर बनाओ', 'ledger master', 'मूल्यह्रास खाता'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “लेजर मास्टर”।',
          '“नया लेजर” दबाएँ।',
          'नाम भरें और “लेजर समूह” चुनें।',
          'खाते में पहले से शेष हो तो शुरुआती शेष डालें।',
          '“सहेजें” चुनें। अब इसे वाउचर में इस्तेमाल किया जा सकता है।',
        ],
        tips: ['व्यय समूह के अंतर्गत मूल्यह्रास खाते पर “गैर-नकद व्यय” चुनें ताकि नकद प्रवाह विवरण उसे वापस जोड़े।', 'लेजर की एंट्री देखने के लिए “स्टेटमेंट देखें” दबाएँ।', 'ग्राहक, सप्लायर और बैंक का लेजर अपने आप बनता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.taxRates',
    category: 'accounting',
    route: '/masters/tax-rates',
    allOf: MV,
    related: ['web.accounting.hsnCodes', 'web.inventory.items'],
    en: {
      title: 'Tax rates',
      description: 'The GST rates you can choose on items and documents.',
      synonyms: ['GST rates', 'tax slabs', 'tax rate list', 'add tax rate', 'GST slab'],
      guide: {
        steps: [
          'Open Accounting, then Tax rates.',
          'Choose New tax rate.',
          'Enter a name and the rate percentage.',
          'Save. It can now be picked on items and lines.',
        ],
        tips: ['Standard rates are already there. Add only what is missing.'],
      },
    },
    hi: {
      title: 'टैक्स दरें',
      description: 'आइटम और दस्तावेज़ों पर चुनी जाने वाली GST दरें।',
      synonyms: ['GST दरें', 'टैक्स स्लैब', 'tax slab', 'tax rate list'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “कर दरें”।',
          '“नई कर दर” दबाएँ।',
          'नाम और दर का प्रतिशत भरें।',
          '“सहेजें” चुनें। अब आइटम और लाइनों में चुनी जा सकती है।',
        ],
        tips: ['सामान्य दरें पहले से मौजूद हैं। जो कम हो वही जोड़ें।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.hsnCodes',
    category: 'accounting',
    route: '/masters/hsn-codes',
    allOf: MV,
    related: ['web.accounting.taxRates', 'web.inventory.items'],
    en: {
      title: 'HSN/SAC codes',
      description: 'The goods and services codes you attach to items, with their default tax rate.',
      synonyms: ['HSN', 'SAC', 'HSN SAC codes', 'HSN code list', 'add HSN code'],
      guide: {
        steps: [
          'Open Accounting, then HSN/SAC codes.',
          'Choose New HSN/SAC code.',
          'Enter the code, a description and its default tax rate.',
          'Save. Pick it on an item to fill the tax rate for you.',
        ],
        tips: [NEW_EN],
      },
    },
    hi: {
      title: 'HSN / SAC कोड',
      description: 'माल और सेवाओं के कोड जो आइटम से जुड़ते हैं, उनकी डिफ़ॉल्ट टैक्स दर के साथ।',
      synonyms: ['HSN कोड', 'SAC कोड', 'hsn sac', 'hsn list'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “HSN/SAC कोड”।',
          '“नया HSN/SAC कोड” दबाएँ।',
          'कोड, विवरण और डिफ़ॉल्ट टैक्स दर भरें।',
          '“सहेजें” चुनें। आइटम पर चुनने से टैक्स दर अपने आप भर जाती है।',
        ],
        tips: [NEW_HI],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.budgets',
    category: 'accounting',
    route: '/budgets',
    allOf: ['budgets.view'],
    related: ['web.accounting.costCentres', 'web.accounting.trialBalance'],
    en: {
      title: 'Budgets',
      description: 'Plan income and spending by month and compare the plan with the actual figures.',
      synonyms: ['budget', 'budget vs actual', 'budget variance', 'spending limit', 'yearly plan', 'forecast'],
      guide: {
        steps: [
          'Open Accounting, then Budgets, and choose New budget.',
          'Give it a name and pick the financial year.',
          'Add the ledgers you want to plan and type an amount for each month.',
          'Save, then open the budget to see it next to the actual figures.',
        ],
        tips: ['Copy first month to all fills the whole year in one click.', 'A cost centre budget counts only entries tagged with that cost centre.'],
      },
    },
    hi: {
      title: 'बजट',
      description: 'महीने के हिसाब से आय और खर्च की योजना बनाएँ और वास्तविक आँकड़ों से मिलाएँ।',
      synonyms: ['बजट', 'budget banao', 'खर्च की सीमा', 'budget aur actual'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “बजट”, और “नया बजट” चुनें।',
          'नाम दें और वित्त वर्ष चुनें।',
          'जिन लेजर की योजना बनानी है उन्हें जोड़ें और हर महीने की राशि भरें।',
          '“सहेजें” चुनें, फिर बजट खोलकर वास्तविक आँकड़ों से मिलाएँ।',
        ],
        tips: ['पहला महीना सब में भरें से पूरा साल एक क्लिक में भर जाता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.costCentres',
    category: 'accounting',
    route: '/masters/cost-centres',
    allOf: MV,
    related: ['web.accounting.budgets', 'web.accounting.ledgerMasters'],
    en: {
      title: 'Cost centres',
      description: 'Branches, departments or projects whose income and spending you want to see separately.',
      synonyms: ['cost center', 'cost centre', 'branch wise profit', 'department wise expense', 'project wise expense', 'profit centre'],
      guide: {
        steps: [
          'Open Accounting, then Cost centres, and choose New cost centre.',
          'Enter a name, such as a branch or department, and save.',
          'Choose the cost centre on journal lines and on expenses.',
          'See the totals under Budgets, By cost centre.',
        ],
        tips: ['The cost centre field appears on entries once you have made one.'],
      },
    },
    hi: {
      title: 'लागत केंद्र',
      description: 'शाखाएँ, विभाग या प्रोजेक्ट जिनकी आय और खर्च आप अलग देखना चाहते हैं।',
      synonyms: ['लागत केंद्र', 'cost centre banao', 'शाखा के अनुसार खर्च', 'branch ka kharcha'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “लागत केंद्र”, और “नया लागत केंद्र” चुनें।',
          'शाखा या विभाग जैसा नाम भरें और सहेजें।',
          'जर्नल की लाइनों और खर्चों पर लागत केंद्र चुनें।',
          '“बजट” में “लागत केंद्र के अनुसार” के तहत जोड़ देखें।',
        ],
        tips: ['एक लागत केंद्र बनाते ही एंट्री में यह फ़ील्ड दिखने लगता है।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.budget.create',
    category: 'accounting',
    route: '/budgets/new',
    allOf: ['budgets.view', 'budgets.create'],
    related: ['web.accounting.budgets'],
    en: {
      title: 'New budget',
      description: 'Set monthly amounts for income and spending ledgers.',
      synonyms: ['create budget', 'add budget', 'make a budget', 'set monthly budget'],
      guide: {
        steps: [
          'Open Budgets and choose New budget.',
          'Enter a name and pick the year.',
          'Add ledgers and type an amount for each month.',
          'Choose Save.',
        ],
        tips: ['A month left empty counts as nothing planned.'],
      },
    },
    hi: {
      title: 'नया बजट',
      description: 'आय और खर्च के लेजर की मासिक राशियाँ तय करें।',
      synonyms: ['नया बजट बनाएँ', 'naya budget', 'budget set karo'],
      guide: {
        steps: [
          '“बजट” खोलें और “नया बजट” चुनें।',
          'नाम भरें और वर्ष चुनें।',
          'लेजर जोड़ें और हर महीने की राशि भरें।',
          '“सहेजें” दबाएँ।',
        ],
        tips: ['खाली महीने का मतलब है कि कुछ तय नहीं।'],
      },
    },
  }),
  webEntry({
    id: 'web.accounting.costCentreSummary',
    category: 'accounting',
    route: '/budgets/cost-centres',
    allOf: ['budgets.view'],
    related: ['web.accounting.costCentres', 'web.accounting.budgets'],
    en: {
      title: 'Figures by cost centre',
      description: 'Income, spending and what is left for each branch, department or project.',
      synonyms: ['branch wise report', 'department wise report', 'cost centre report', 'branch profit'],
      guide: {
        steps: [
          'Open Accounting, then Budgets.',
          'Choose the By cost centre tab.',
          'Pick the date range.',
          'Read income, spending and what is left per cost centre.',
        ],
        tips: ['The last row is everything posted without a cost centre.'],
      },
    },
    hi: {
      title: 'लागत केंद्र के आँकड़े',
      description: 'हर शाखा, विभाग या प्रोजेक्ट की आय, खर्च और बचा हुआ।',
      synonyms: ['शाखा की रिपोर्ट', 'branch report', 'cost centre report', 'vibhag ki report'],
      guide: {
        steps: [
          '“लेखा” खोलें, फिर “बजट”।',
          '“लागत केंद्र के अनुसार” टैब चुनें।',
          'तारीख सीमा चुनें।',
          'हर लागत केंद्र की आय, खर्च और बचत देखें।',
        ],
        tips: ['आख़िरी पंक्ति में बिना लागत केंद्र की पोस्टिंग हैं।'],
      },
    },
  }),
];
