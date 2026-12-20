import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const MV = ['masters.view'];
const NEW_EN = 'Deactivate a record instead of deleting it. Past documents keep working.';
const NEW_HI = 'रिकॉर्ड मिटाने की जगह Deactivate करें। पुराने दस्तावेज़ वैसे ही रहते हैं।';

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
          'Masters का बाएँ मेन्यू में अपना आइटम नहीं है। सर्च में Masters लिखकर खोलें, या बाएँ मेन्यू के अपने सेक्शन से कोई भी सूची खोलें।',
          'हर कार्ड एक सूची है, जो Sales, Purchases, Inventory, Banking, Accounting और Expenses में बँटी है।',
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
      synonyms: ['customer list', 'debtors', 'sundry debtors', 'clients', 'buyers', 'party list customers', 'add customer', 'customer master'],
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
          'Sales खोलें, फिर Customers।',
          'नाम, GSTIN या फ़ोन से खोजें।',
          'New customer दबाकर नाम, GSTIN, पता और संपर्क भरें।',
          'पहले से बकाया हो तो भुगतान शर्तें और शुरुआती शेष डालें।',
          'Save करें। अब इनवॉइस और रसीद में ग्राहक चुना जा सकता है।',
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
          'Purchases खोलें, फिर Suppliers।',
          'नाम, GSTIN या फ़ोन से खोजें।',
          'New supplier दबाकर नाम, GSTIN, पता और संपर्क भरें।',
          'पहले से देना हो तो भुगतान शर्तें और शुरुआती शेष डालें।',
          'Save करें। अब बिल और भुगतान में सप्लायर चुना जा सकता है।',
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
          'Banking खोलें, फिर Bank accounts।',
          'New bank account दबाएँ।',
          'खाते का नाम, नंबर, IFSC और बैंक भरें।',
          'बही शुरू होने की तारीख का शुरुआती शेष डालें।',
          'Save करें। उसका लेजर अपने आप बन जाता है।',
        ],
        tips: ['इनवॉइस पर कौन-सा खाता छपे, यह Settings के Printing में चुनें।'],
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
          'Expenses खोलें, फिर Expense categories।',
          'New expense category दबाएँ।',
          'नाम और अगर हो तो उसकी डिफ़ॉल्ट GST दर भरें।',
          'Save करें। खर्च दर्ज करते समय वह दिखने लगती है।',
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
          'Accounting खोलें, फिर Chart of accounts।',
          'किसी समूह को खोलकर देखें कि उसके नीचे क्या है।',
          'New ledger group दबाएँ और पैरेंट समूह चुनें।',
          'Save करें। अब उसके नीचे लेजर रखे जा सकते हैं।',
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
          'Accounting खोलें, फिर Ledger masters।',
          'New ledger दबाएँ।',
          'नाम भरें और Ledger group चुनें।',
          'खाते में पहले से शेष हो तो शुरुआती शेष डालें।',
          'Save करें। अब इसे वाउचर में इस्तेमाल किया जा सकता है।',
        ],
        tips: ['व्यय समूह के अंतर्गत मूल्यह्रास खाते पर Non-cash expense चुनें ताकि नकद प्रवाह विवरण उसे वापस जोड़े।', 'लेजर की एंट्री देखने के लिए View statement दबाएँ।', 'ग्राहक, सप्लायर और बैंक का लेजर अपने आप बनता है।'],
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
          'Accounting खोलें, फिर Tax rates।',
          'New tax rate दबाएँ।',
          'नाम और दर का प्रतिशत भरें।',
          'Save करें। अब आइटम और लाइनों में चुनी जा सकती है।',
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
          'Accounting खोलें, फिर HSN/SAC codes।',
          'New HSN/SAC code दबाएँ।',
          'कोड, विवरण और डिफ़ॉल्ट टैक्स दर भरें।',
          'Save करें। आइटम पर चुनने से टैक्स दर अपने आप भर जाती है।',
        ],
        tips: [NEW_HI],
      },
    },
  }),
];
