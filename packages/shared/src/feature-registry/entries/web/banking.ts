import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

const VIEW = ['banking.view'];
const CREATE = ['banking.view', 'banking.create'];
const REVIEW_TIP_EN = 'If your company sends documents for review, Post becomes Submit for review.';
const REVIEW_TIP_HI = 'अगर आपकी कंपनी में समीक्षा चालू है तो “पोस्ट करें” की जगह “समीक्षा के लिए भेजें” दिखता है।';

export const bankingEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.banking.receipts',
    category: 'banking',
    route: '/banking/receipts',
    allOf: VIEW,
    related: ['web.banking.receipts.create', 'web.sales.invoices', 'web.banking.cheques'],
    en: {
      title: 'Receipts',
      description: 'Money received from customers and others, settled against invoices.',
      synonyms: ['money received', 'customer payment received', 'receipt voucher', 'collections', 'paisa aaya', 'payments received', 'receipt list', 'incoming payments'],
      guide: {
        steps: [
          'Open Banking from the left menu. Receipts is the first tab.',
          'Search by number, party or reference, or use the filters.',
          'Open a receipt to view, edit a draft, post it or void it.',
          'Choose Receive payment to record another payment you received.',
        ],
        tips: ['Use Change allocation on a posted receipt to re-settle it against other invoices.', 'Post-dated cheques can be posted only on or after the cheque date.'],
      },
    },
    hi: {
      title: 'रसीदें',
      description: 'ग्राहकों और अन्य से मिला पैसा, इनवॉइस से मिलान के साथ।',
      synonyms: ['प्राप्ति', 'जमा', 'paisa aaya', 'receipt', 'payment mila', 'receipt voucher'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बैंकिंग” खोलें। “रसीदें” पहला टैब है।',
          'नंबर, पार्टी या रेफ़रेंस से सर्च करें, या फ़िल्टर लगाएँ।',
          'रसीद खोलकर देखें, ड्राफ़्ट बदलें, “पोस्ट करें” चुनें या “रद्द करें” चुनें।',
          'मिला हुआ नया पैसा दर्ज करने के लिए “भुगतान प्राप्त करें” दबाएँ।',
        ],
        tips: ['पोस्ट हुई रसीद को दूसरे इनवॉइस से मिलाने के लिए “मिलान बदलें” दबाएँ।'],
      },
    },
  }),
  webEntry({
    id: 'web.banking.receipts.create',
    kind: 'action',
    category: 'banking',
    route: '/banking/receipts/new',
    allOf: CREATE,
    suggested: true,
    related: ['web.banking.receipts', 'web.sales.invoices'],
    en: {
      title: 'Receive payment',
      description: 'Record money received and spread it across the party\'s open invoices.',
      synonyms: ['new receipt', 'record receipt', 'receive money', 'collect payment', 'customer paid', 'enter receipt voucher', 'record customer payment', 'paisa mila'],
      guide: {
        steps: [
          'Choose Receive payment on the Receipts tab, or Create then Receive payment on Home.',
          'Pick the Received into account (cash or bank) and the date.',
          'Search the party in Received from.',
          'Enter the Amount and the Payment mode. For a cheque, add the cheque number, date and bank.',
          'Under Settle invoices, use Allocate oldest first or enter amounts. What is left stays on account.',
          'Choose Save draft, or Save & post.',
        ],
        tips: ['An unallocated amount is recorded as an advance, without GST.', 'Post-dated cheques can be posted only on or after the cheque date.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'भुगतान प्राप्त करें',
      description: 'मिला पैसा दर्ज करें और उसे पार्टी के खुले इनवॉइस में बाँटें।',
      synonyms: ['नई रसीद', 'पैसा मिला', 'paisa mila', 'receipt banao', 'payment receive karo', 'customer ne paisa diya'],
      guide: {
        steps: [
          '“रसीदें” टैब पर “भुगतान प्राप्त करें” दबाएँ, या “होम” पर “बनाएँ” में “भुगतान प्राप्त करें” चुनें।',
          '“किस खाते में मिला” खाता (नकद या बैंक) और तारीख चुनें।',
          '“किससे मिला” में पार्टी खोजें।',
          '“रकम” और “भुगतान का तरीका” भरें। चेक हो तो चेक नंबर, तारीख और बैंक जोड़ें।',
          '“इनवॉइस मिलाएँ” में “सबसे पुराने से मिलाएँ” दबाएँ या रकम भरें। बची रकम खाते पर रहती है।',
          '“ड्राफ़्ट सेव करें” दबाएँ, या “सहेजें और पोस्ट करें”।',
        ],
        tips: ['जो रकम बाँटी न जाए वह बिना GST के एडवांस दर्ज होती है।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.banking.payments',
    category: 'banking',
    route: '/banking/payments',
    allOf: VIEW,
    related: ['web.banking.payments.create', 'web.purchases.bills', 'web.banking.cheques'],
    en: {
      title: 'Payments',
      description: 'Money paid to suppliers and others, settled against bills and expenses.',
      synonyms: ['money paid', 'supplier payment', 'payment voucher', 'pay a bill', 'payments made', 'payment list', 'outgoing payments', 'vendor payments'],
      guide: {
        steps: [
          'Open Banking from the left menu, then the Payments tab.',
          'Search by number, party or reference, or use the filters.',
          'Open a payment to view, edit a draft, post it or void it.',
          'Choose Make payment to record another payment you made.',
        ],
        tips: ['Use Change allocation on a posted payment to re-settle it against other bills.'],
      },
    },
    hi: {
      title: 'भुगतान',
      description: 'सप्लायरों और अन्य को दिया पैसा, बिलों और खर्चों से मिलान के साथ।',
      synonyms: ['भुगतान', 'paisa diya', 'payment', 'supplier ko payment', 'payment voucher', 'bill ka bhugtan'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बैंकिंग” खोलें, फिर “भुगतान” टैब।',
          'नंबर, पार्टी या रेफ़रेंस से सर्च करें, या फ़िल्टर लगाएँ।',
          'भुगतान खोलकर देखें, ड्राफ़्ट बदलें, “पोस्ट करें” चुनें या “रद्द करें” चुनें।',
          'दिया हुआ नया पैसा दर्ज करने के लिए “भुगतान करें” दबाएँ।',
        ],
        tips: ['पोस्ट हुए भुगतान को दूसरे बिलों से मिलाने के लिए “मिलान बदलें” दबाएँ।'],
      },
    },
  }),
  webEntry({
    id: 'web.banking.payments.create',
    kind: 'action',
    category: 'banking',
    route: '/banking/payments/new',
    allOf: CREATE,
    suggested: true,
    related: ['web.banking.payments', 'web.purchases.bills'],
    en: {
      title: 'Make payment',
      description: 'Record money paid and spread it across the party\'s open bills.',
      synonyms: ['new payment', 'record payment', 'pay supplier', 'pay vendor', 'enter payment voucher', 'record supplier payment', 'pay rent', 'paisa bhej diya'],
      guide: {
        steps: [
          'Choose Make payment on the Payments tab, or Create then Make payment on Home.',
          'Pick the Paid from account (cash or bank) and the date.',
          'Search the party in Paid to, or pick a ledger such as Rent if there is nothing to settle.',
          'Enter the Amount and the Payment mode. For a cheque, add the number and date.',
          'Under Settle bills and expenses, use Allocate oldest first or enter amounts.',
          'Choose Save draft, or Save & post.',
        ],
        tips: ['A payment to a ledger has nothing to allocate.', 'Whatever is not allocated stays on account with the party.', REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'भुगतान करें',
      description: 'दिया पैसा दर्ज करें और उसे पार्टी के खुले बिलों में बाँटें।',
      synonyms: ['नया भुगतान', 'भुगतान दर्ज करो', 'payment karo', 'supplier ko paisa do', 'payment banao', 'kiraya diya'],
      guide: {
        steps: [
          '“भुगतान” टैब पर “भुगतान करें” दबाएँ, या “होम” पर “बनाएँ” में “भुगतान करें” चुनें।',
          '“किस खाते से दिया” खाता (नकद या बैंक) और तारीख चुनें।',
          '“किसे दिया” में पार्टी खोजें, या मिलान न करना हो तो किराया जैसा लेजर चुनें।',
          '“रकम” और “भुगतान का तरीका” भरें। चेक हो तो नंबर और तारीख जोड़ें।',
          '“बिल और खर्च मिलाएँ” में “सबसे पुराने से मिलाएँ” दबाएँ या रकम भरें।',
          '“ड्राफ़्ट सेव करें” दबाएँ, या “सहेजें और पोस्ट करें”।',
        ],
        tips: ['लेजर को भुगतान में बाँटने को कुछ नहीं होता।', REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.banking.contras',
    category: 'banking',
    route: '/banking/contras',
    allOf: VIEW,
    related: ['web.banking.contras.create'],
    en: {
      title: 'Contra entries',
      description: 'Transfers between your own cash and bank accounts.',
      synonyms: ['contra', 'contra voucher', 'cash deposit', 'cash withdrawal', 'bank transfer between accounts', 'fund transfer', 'contra list'],
      guide: {
        steps: [
          'Open Banking from the left menu, then the Contra tab.',
          'Search or filter to find an entry.',
          'Open an entry to view, edit a draft, post it or void it.',
          'Choose New contra entry to move money between two of your accounts.',
        ],
        tips: ['A contra moves money between your own accounts, so it never touches customers or suppliers.'],
      },
    },
    hi: {
      title: 'कॉन्ट्रा एंट्री',
      description: 'आपके अपने नकद और बैंक खातों के बीच पैसे का हस्तांतरण।',
      synonyms: ['कॉन्ट्रा', 'नकद जमा', 'cash jama', 'cash nikala', 'contra entry', 'bank to bank transfer'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बैंकिंग” खोलें, फिर “कॉन्ट्रा” टैब।',
          'एंट्री खोजने के लिए सर्च या फ़िल्टर इस्तेमाल करें।',
          'एंट्री खोलकर देखें, ड्राफ़्ट बदलें, “पोस्ट करें” चुनें या “रद्द करें” चुनें।',
          'अपने दो खातों के बीच पैसा भेजने के लिए “नई कॉन्ट्रा प्रविष्टि” दबाएँ।',
        ],
        tips: ['कॉन्ट्रा आपके अपने खातों के बीच होता है, इसलिए ग्राहक या सप्लायर को नहीं छूता।'],
      },
    },
  }),
  webEntry({
    id: 'web.banking.contras.create',
    kind: 'action',
    category: 'banking',
    route: '/banking/contras/new',
    allOf: CREATE,
    related: ['web.banking.contras'],
    en: {
      title: 'New contra entry',
      description: 'Move money between two of your cash or bank accounts.',
      synonyms: ['create contra', 'deposit cash in bank', 'withdraw cash from bank', 'transfer money between banks', 'record contra voucher', 'move cash to bank'],
      guide: {
        steps: [
          'Choose New contra entry on the Contra tab.',
          'Pick the account the money leaves and the account it enters.',
          'Set the date and enter the Amount.',
          'Add the cheque or reference details if there are any.',
          'Choose Save draft, or Save & post.',
        ],
        tips: [REVIEW_TIP_EN],
      },
    },
    hi: {
      title: 'नई कॉन्ट्रा एंट्री',
      description: 'अपने दो नकद या बैंक खातों के बीच पैसा भेजें।',
      synonyms: ['कॉन्ट्रा बनाओ', 'बैंक में नकद जमा करो', 'contra banao', 'cash bank mein jama karo', 'bank se cash nikalo'],
      guide: {
        steps: [
          '“कॉन्ट्रा” टैब पर “नई कॉन्ट्रा प्रविष्टि” दबाएँ।',
          'जिस खाते से पैसा निकलता है और जिसमें जाता है, दोनों चुनें।',
          'तारीख तय करें और “रकम” भरें।',
          'चेक या रेफ़रेंस की जानकारी हो तो जोड़ें।',
          '“ड्राफ़्ट सेव करें” दबाएँ, या “सहेजें और पोस्ट करें”।',
        ],
        tips: [REVIEW_TIP_HI],
      },
    },
  }),
  webEntry({
    id: 'web.banking.smallBalances',
    category: 'banking',
    route: '/banking/small-balances',
    allOf: VIEW,
    related: ['web.banking.onAccount', 'web.sales.invoices', 'web.purchases.bills'],
    en: {
      title: 'Small balances',
      description: 'Clear many leftovers of a few rupees on invoices and bills in one go.',
      synonyms: ['small balance write off', 'write off', 'kasar together', 'round off balance', 'bulk write off', 'leftover balance', 'clear small dues', 'discount allowed', 'rounding difference'],
      guide: {
        steps: [
          'Open Banking from the left menu, then the Small balances tab.',
          'Choose customers or suppliers and the largest amount to show.',
          'Tick the documents to clear and choose Clear.',
          'Check the total and the date, then confirm.',
        ],
        tips: ['Only documents that are already partly paid are listed.', 'GST does not change. To reduce GST as well, use Settle balance on the document.', 'Use Undo under Cleared recently to bring a balance back.'],
      },
    },
    hi: {
      title: 'छोटे बैलेंस',
      description: 'इनवॉइस और बिलों में बचे कुछ रुपये एक साथ बंद करें।',
      synonyms: ['कसर एक साथ', 'छोटा बैलेंस', 'बैलेंस बंद करें', 'kasar ek saath', 'chhota balance hatao', 'write off karo'],
      guide: {
        steps: [
          'बाएँ मेन्यू से बैंकिंग खोलें, फिर छोटे बैलेंस टैब।',
          'ग्राहक या सप्लायर और सबसे बड़ी राशि चुनें।',
          'जिन दस्तावेज़ों को बंद करना है उन्हें चुनें और बंद करें दबाएँ।',
          'कुल राशि और तारीख जाँचकर पुष्टि करें।',
        ],
        tips: ['केवल वे दस्तावेज़ दिखते हैं जिनका कुछ भुगतान हो चुका है।', 'GST नहीं बदलता। GST भी घटाना हो तो दस्तावेज़ पर बैलेंस सेटल करें चुनें।'],
      },
    },
  }),
  webEntry({
    id: 'web.banking.onAccount',
    category: 'banking',
    route: '/banking/on-account',
    allOf: VIEW,
    related: ['web.banking.receipts', 'web.banking.payments', 'web.sales.invoices', 'web.purchases.bills'],
    en: {
      title: 'On account',
      description: 'Match money received or paid outside Banking to the invoices and bills it belongs to.',
      synonyms: [
        'on account',
        'unallocated payments',
        'unmatched receipts',
        'match payment to invoice',
        'settle advance',
        'adjust advance',
        'bill wise adjustment',
        'against reference',
        'party adjustment',
        'apply payment to invoice',
      ],
      guide: {
        steps: [
          'Open Banking from the left menu, then the On account tab.',
          'Filter by party, or by money received or paid, to find the entry.',
          'Choose Match on the row. The drawer lists that party’s open invoices or bills.',
          'Choose Fill oldest first, or type an amount against each invoice or bill, then Save matches.',
          'Open the invoice or bill and check its payments panel shows Paid and the balance has dropped.',
        ],
        tips: [
          'Matching changes what shows as paid. Your books do not change.',
          'You can remove a match later, and the invoice balance comes back.',
          'A matched entry cannot be deleted until its matches are removed.',
        ],
      },
    },
    hi: {
      title: 'खाते में',
      description: 'बैंकिंग से बाहर मिले या दिए पैसे को उसके इनवॉइस और बिलों से मिलाएँ।',
      synonyms: ['ऑन अकाउंट', 'बिल से मिलान', 'advance adjust', 'payment ko bill se milao', 'bill wise'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बैंकिंग” खोलें, फिर “खाते में” टैब।',
          'एंट्री ढूँढने के लिए पार्टी से, या मिले/दिए पैसे से फ़िल्टर करें।',
          'पंक्ति पर “मिलान करें” दबाएँ। ड्रॉअर में उस पार्टी के खुले इनवॉइस या बिल दिखेंगे।',
          '“सबसे पुराने से भरें” दबाएँ, या हर इनवॉइस या बिल के सामने राशि लिखें, फिर “मिलान सहेजें”।',
          'इनवॉइस या बिल खोलकर देखें कि पेमेंट पैनल में “चुकाया गया” दिख रहा है और बकाया घट गया है।',
        ],
        tips: [
          'मिलान से केवल यह बदलता है कि क्या चुकता दिखे। आपकी बही नहीं बदलती।',
          'मिलान बाद में हटा सकते हैं, तब इनवॉइस का बकाया लौट आता है।',
          'मिलान वाली एंट्री तब तक हटाई नहीं जा सकती जब तक उसके मिलान न हटें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.banking.cheques',
    category: 'banking',
    route: '/banking/cheques',
    allOf: VIEW,
    related: ['web.banking.reconciliation', 'web.banking.receipts', 'web.banking.payments'],
    en: {
      title: 'Cheque register',
      description: 'Every cheque you received or issued, with its presented, cleared or bounced status.',
      synonyms: ['cheques', 'cheque list', 'cheque status', 'post-dated cheques', 'PDC', 'bounced cheques', 'cheque bounce', 'cheque tracking', 'cheque register'],
      guide: {
        steps: [
          'Open Banking from the left menu, then the Cheques tab.',
          'Filter by Direction (Received or Issued) and by status, or search by cheque number or party.',
          'Choose Open to post on a draft cheque entry, or Mark presented once the cheque is deposited.',
          'If the bank returns it, choose Bounce, enter the date and reason, and preview the reversal.',
          'Confirm the bounce. The invoices or bills it settled reopen.',
          'Use Export to download the cheques you filtered as Excel or PDF, or Print to open the PDF.',
        ],
        tips: ['A bounce posts a reversing entry and cannot be undone.', 'A cheque already reconciled must be unmatched in Reconciliation first.'],
      },
    },
    hi: {
      title: 'चेक रजिस्टर',
      description: 'आपके लिए या आपके दिए हर चेक की स्थिति: “जमा किया गया”, “क्लियर हुआ” या “बाउंस हुआ”।',
      synonyms: ['चेक', 'चेक सूची', 'cheque list hindi', 'cheque wapas aaya', 'post dated cheque', 'cheque ki status', 'चेक रजिस्टर'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बैंकिंग” खोलें, फिर “चेक” टैब।',
          '“दिशा” (“प्राप्त” या “जारी”) और स्थिति से फ़िल्टर करें, या चेक नंबर या पार्टी से सर्च करें।',
          'ड्राफ़्ट चेक एंट्री पर “पोस्ट करने के लिए खोलें” दबाएँ, या चेक जमा होने पर “जमा किया चिह्नित करें”।',
          'बैंक लौटा दे तो “बाउंस करें” दबाएँ, तारीख और कारण भरें और रिवर्सल का प्रीव्यू देखें।',
          'बाउंस की पुष्टि करें। उससे निपटे इनवॉइस या बिल फिर खुल जाते हैं।',
          'फ़िल्टर किए चेक Excel या PDF में पाने के लिए “एक्सपोर्ट”, या छापने के लिए “प्रिंट” दबाएँ।',
        ],
        tips: ['बाउंस पर उलटी एंट्री बनती है और वापस नहीं होती।'],
      },
    },
  }),
  webEntry({
    id: 'web.banking.chequeLayout',
    category: 'banking',
    route: '/banking/cheque-layout',
    allOf: VIEW,
    related: ['web.banking.cheques', 'web.banking.payments'],
    en: {
      title: 'Cheque printing',
      description: 'Print the date, name and amount on your own bank cheques, placed right for each bank.',
      synonyms: ['print cheque', 'cheque printing', 'cheque layout', 'cheque format', 'cheque leaf', 'cheque template', 'write cheque', 'account payee'],
      guide: {
        steps: [
          'Open Banking, then Cheques, then Cheque layout, and choose the bank account.',
          'Measure your cheque and type the positions in millimetres. The preview follows.',
          'Choose Print a trial page, print it on plain paper and hold it over a real cheque.',
          'Choose Save layout.',
          'Open a payment made by cheque and choose Print cheque.',
        ],
        tips: ['Print at actual size, not “fit to page”.', 'A cheque printed before shows a warning, so the same leaf is not printed twice by mistake.'],
      },
    },
    hi: {
      title: 'चेक प्रिंटिंग',
      description: 'अपने बैंक के चेक पर तारीख, नाम और राशि सही जगह प्रिंट करें।',
      synonyms: ['चेक प्रिंट', 'cheque print karna', 'चेक का लेआउट', 'cheque par naam', 'चेक छापना', 'account payee cheque'],
      guide: {
        steps: [
          '“बैंकिंग” खोलें, फिर “चेक”, फिर “चेक का लेआउट”, और बैंक खाता चुनें।',
          'अपना चेक नापें और जगहें मिलीमीटर में लिखें। पूर्वावलोकन साथ-साथ बदलता है।',
          '“नमूना पेज प्रिंट करें” दबाएँ, सादे कागज़ पर छापें और असली चेक पर रखकर देखें।',
          '“लेआउट सहेजें” दबाएँ।',
          'चेक से किया भुगतान खोलें और “चेक प्रिंट करें” दबाएँ।',
        ],
        tips: ['असली साइज़ में प्रिंट करें, “fit to page” में नहीं।', 'पहले छपे चेक पर चेतावनी दिखती है, ताकि वही चेक गलती से दो बार न छपे।'],
      },
    },
  }),
  webEntry({
    id: 'web.banking.reconciliation',
    category: 'banking',
    route: '/banking/reconciliation',
    allOf: VIEW,
    suggested: true,
    related: ['web.statement.uploads', 'web.banking.cheques', 'web.banking.bankAccounts'],
    en: {
      title: 'Bank reconciliation',
      description: 'Match your books against the bank statement and clear the difference.',
      synonyms: ['BRS', 'bank reconciliation statement', 'match bank', 'reconcile bank', 'bank matching', 'auto match bank', 'clear bank entries'],
      guide: {
        steps: [
          'Open Banking from the left menu, then the Reconciliation tab.',
          'Choose Reconcile on the bank account. Upload its statement first if there is none.',
          'Choose Auto-match, check the proposed pairs and confirm to reconcile them.',
          'For the rest, select a book entry and a bank line, then choose Match. Use Create entry for a bank line with no book entry.',
          'Check the matched list and that the difference is cleared.',
          'Use Export or Print at the top to get the bank reconciliation statement for the chosen date.',
        ],
        tips: ['Nothing is matched until you confirm.', 'Link a ledger to the bank account in Masters first, or it cannot be reconciled.', 'Undo a match before you void or bounce its entry.'],
      },
    },
    hi: {
      title: 'बैंक मिलान',
      description: 'अपनी बही को बैंक स्टेटमेंट से मिलाएँ और अंतर साफ़ करें।',
      synonyms: ['बैंक मिलान', 'बैंक रिकंसिलिएशन', 'bank reconcile karo', 'bank match karo', 'bank milan'],
      guide: {
        steps: [
          'बाएँ मेन्यू से “बैंकिंग” खोलें, फिर “बैंक मिलान” टैब।',
          'बैंक खाते पर “मिलान करें” दबाएँ। स्टेटमेंट न हो तो पहले अपलोड करें।',
          '“ऑटो-मिलान” दबाएँ, प्रस्तावित जोड़ियाँ जाँचें और पुष्टि करके मिलाएँ।',
          'बाकी के लिए बही की एंट्री और बैंक लाइन चुनकर “मिलान करें” दबाएँ। बैंक लाइन की बही एंट्री न हो तो “प्रविष्टि बनाएँ”।',
          'मिलाई गई सूची देखें और जाँचें कि अंतर साफ़ हो गया।',
          'चुनी तारीख का बैंक मिलान विवरण पाने के लिए ऊपर “एक्सपोर्ट” या “प्रिंट” दबाएँ।',
        ],
        tips: ['आपकी पुष्टि के बिना कुछ नहीं मिलता।', 'पहले “मास्टर” में बैंक खाते से लेजर जोड़ें, वरना मिलान नहीं हो सकता।'],
      },
    },
  }),
];
