import { webEntry } from './define.js';
import type { WebEntryInput } from './define.js';
import type { FeatureEntry } from '../../types.js';

const SV = ['settings.view'];
const SAVE_TIP_EN = 'Save changes appears once you edit something.';
const SAVE_TIP_HI = 'कुछ बदलने पर ही “बदलाव सहेजें” दिखता है।';

const e = (i: Omit<WebEntryInput, 'category'>) => webEntry({ category: 'settings', ...i });

export const settingsEntries: FeatureEntry[] = [
  e({
    id: 'web.settings.company',
    route: '/settings/company',
    allOf: ['company.view'],
    related: ['web.settings.documents', 'web.settings.printing'],
    en: {
      title: 'Company profile',
      description: 'Your company name, GSTIN, PAN, address and other details used on documents.',
      synonyms: ['company profile', 'company details', 'business details', 'change GSTIN', 'company address', 'my business info'],
      guide: {
        steps: [
          'Open Settings, then Company.',
          'Fill in anything the banner says is missing.',
          'Edit the name, GSTIN, PAN, address and contact.',
          'Choose Save changes.',
        ],
        tips: ['These details print on your invoices.', SAVE_TIP_EN],
      },
    },
    hi: {
      title: 'कंपनी प्रोफ़ाइल',
      description: 'आपकी कंपनी का नाम, GSTIN, PAN, पता और दस्तावेज़ों पर आने वाले विवरण।',
      synonyms: ['कंपनी प्रोफ़ाइल', 'company details', 'कंपनी का पता', 'gstin badlo'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “कंपनी”।',
          'बैनर जो कमी बताए उसे भरें।',
          'नाम, GSTIN, PAN, पता और संपर्क बदलें।',
          '“बदलाव सहेजें” दबाएँ।',
        ],
        tips: ['ये विवरण आपके इनवॉइस पर छपते हैं।', SAVE_TIP_HI],
      },
    },
  }),
  e({
    id: 'web.settings.signIns',
    route: '/settings/users?view=sign-ins',
    allOf: ['users.view'],
    related: ['web.settings.users', 'web.settings.audit'],
    en: {
      title: 'Sign-in history',
      description: 'See who signed in, when, from which device, and which tries failed.',
      synonyms: ['login history', 'who logged in', 'last login', 'failed login', 'login record', 'sign in log'],
      guide: {
        steps: ['Open Settings, then Users.', 'Go down to Sign-in history.', 'Choose Filters to pick a person, the result or the dates.'],
        tips: ['A wrong password or a locked account is listed too.'],
      },
    },
    hi: {
      title: 'साइन-इन का इतिहास',
      description: 'देखें किसने, कब और किस डिवाइस से साइन इन किया, और कौन सी कोशिशें असफल रहीं।',
      synonyms: ['लॉगिन हिस्ट्री', 'login history', 'किसने लॉगिन किया', 'आखिरी लॉगिन'],
      guide: {
        steps: ['“सेटिंग” खोलें, फिर “यूज़र”।', 'नीचे “साइन-इन का इतिहास” देखें।', '“फ़िल्टर” से व्यक्ति, नतीजा या तारीख चुनें।'],
        tips: ['गलत पासवर्ड और लॉक खाता भी सूची में दिखते हैं।'],
      },
    },
  }),
  e({
    id: 'web.settings.users',
    route: '/settings/users',
    allOf: ['users.view'],
    related: ['web.settings.access', 'web.settings.company'],
    en: {
      title: 'Users',
      description: 'People who can sign in to this company: invite, change roles and deactivate.',
      synonyms: ['invite user', 'team members', 'add staff', 'add user', 'user list', 'manage users'],
      guide: {
        steps: [
          'Open Settings, then Users.',
          'Choose Invite and enter the email, name, mobile and roles.',
          'Send invitation. They appear under Invitations until they accept.',
          'Use Change roles on a member to adjust their access.',
          'Deactivate someone who no longer works with you.',
        ],
        tips: ['Revoke an invitation sent to the wrong address.', 'Press i to start an invitation.'],
      },
    },
    hi: {
      title: 'उपयोगकर्ता',
      description: 'वे लोग जो इस कंपनी में साइन इन कर सकते हैं: आमंत्रित करें, भूमिकाएँ बदलें और बंद करें।',
      synonyms: ['उपयोगकर्ता', 'user jodo', 'staff add karo', 'टीम सदस्य', 'invite karo'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “यूज़र”।',
          '“आमंत्रित करें” दबाकर ईमेल, नाम, मोबाइल और भूमिकाएँ भरें।',
          '“आमंत्रण भेजें” दबाएँ। स्वीकार करने तक वे “आमंत्रण” में दिखते हैं।',
          'सदस्य की “भूमिकाएँ बदलें” से उसकी पहुँच बदलें।',
          'जो अब साथ काम नहीं करता उसे “निष्क्रिय करें” चुनें।',
        ],
        tips: ['गलत पते पर भेजा आमंत्रण “वापस लें” चुनें।', 'आमंत्रण शुरू करने के लिए i दबाएँ।'],
      },
    },
  }),
  e({
    id: 'web.settings.access',
    route: '/settings/access',
    allOf: ['users.view'],
    related: ['web.settings.users'],
    en: {
      title: 'Accountant and support access',
      description: 'Which CA firms can see your books, and whether our support team may look when you ask for help.',
      synonyms: ['who has access', 'my accountant', 'CA access', 'revoke access', 'accountant access', 'CA firm access to my books', 'who can see my books', 'revoke accountant access', 'remove CA access', 'stop sharing books', 'support access', 'let support see my books', 'allow support', 'end support access'],
      guide: {
        steps: [
          'Open Settings, then Access.',
          'Read the list of CA firms that have access to your books.',
          'Choose Revoke access on a firm to stop it.',
          'Choose Restore access if you change your mind.',
          'Under Support access, choose Allow for 24 hours or No when support asks to look.',
        ],
        tips: ['Revoking does not delete anything the firm already entered.', 'Support can only read, and you can end it at any time.'],
      },
    },
    hi: {
      title: 'अकाउंटेंट और सहायता की पहुँच',
      description: 'कौन-सी CA फ़र्म आपकी बही देख सकती है, और मदद माँगने पर हमारी सहायता टीम देख सकती है या नहीं।',
      synonyms: ['किसके पास पहुँच है', 'मेरा अकाउंटेंट', 'ca access', 'access hatao', 'किसके पास एक्सेस है', 'CA ka access hatao', 'support access', 'सहायता पहुँच'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “पहुँच”।',
          'उन CA फ़र्मों की सूची पढ़ें जिनके पास आपकी बही की पहुँच है।',
          'किसी फ़र्म को रोकने के लिए “पहुँच वापस लें” दबाएँ।',
          'मन बदले तो “पहुँच फिर दें” दबाएँ।',
          'सहायता टीम पूछे तो सहायता पहुँच में 24 घंटे के लिए अनुमति दें या मना करें।',
        ],
        tips: ['पहुँच हटाने से फ़र्म की पहले की एंट्री नहीं मिटतीं।', 'सहायता टीम केवल पढ़ सकती है, और आप इसे कभी भी समाप्त कर सकते हैं।'],
      },
    },
  }),
  e({
    id: 'web.settings.documents',
    route: '/settings/documents',
    allOf: SV,
    related: ['web.settings.numbering', 'web.settings.printing'],
    en: {
      title: 'Documents and defaults',
      description: 'Tax-inclusive pricing, rounding and default payment terms for new documents.',
      synonyms: ['document defaults', 'round off', 'tax inclusive prices', 'default payment terms', 'rounding settings', 'credit days default'],
      guide: {
        steps: [
          'Open Settings, then Documents.',
          'Turn on Prices are entered including tax if you quote tax-inclusive rates.',
          'Turn on Round off totals to the nearest rupee and pick the Round-off ledger.',
          'Set Default payment terms in days.',
          'Choose Save changes.',
        ],
        tips: ['Defaults apply to new documents only.', SAVE_TIP_EN],
      },
    },
    hi: {
      title: 'दस्तावेज़ और डिफ़ॉल्ट',
      description: 'टैक्स सहित कीमत, राउंडिंग और नए दस्तावेज़ों की डिफ़ॉल्ट भुगतान शर्तें।',
      synonyms: ['दस्तावेज़ डिफ़ॉल्ट', 'round off', 'tax inclusive', 'payment terms default'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “दस्तावेज़”।',
          'टैक्स सहित दर बताते हों तो “कीमतें कर सहित भरी जाती हैं” चालू करें।',
          '“कुल को नज़दीकी रुपये तक राउंड ऑफ करें” चालू करें और “राउंड ऑफ लेजर” चुनें।',
          '“भुगतान की डिफ़ॉल्ट अवधि” दिनों में डालें।',
          '“बदलाव सहेजें” दबाएँ।',
        ],
        tips: ['डिफ़ॉल्ट सिर्फ़ नए दस्तावेज़ों पर लगते हैं।', SAVE_TIP_HI],
      },
    },
  }),
  e({
    id: 'web.settings.entryRules',
    route: '/settings/entry-rules',
    allOf: SV,
    related: ['web.settings.documents', 'web.settings.numbering'],
    en: {
      title: 'Entry rules',
      description: 'For each kind of entry: what must be filled in, what gives a warning, what is stopped, and the automatic narration.',
      synonyms: ['voucher settings', 'voucher configuration', 'narration required', 'automatic narration', 'auto narration', 'stop negative stock', 'block credit limit', 'overdue customer warning', 'last rate', 'print after saving', 'reference number required'],
      guide: {
        steps: [
          'Open Settings, then Entry rules.',
          'Pick the Kind of entry, such as Sales invoice or Payment.',
          'Tick what must be filled in, and type an Automatic narration if you want one.',
          'For each check choose Allow, Warn or Stop.',
          'Choose Save changes.',
        ],
        tips: ['A draft is always saved. The rules apply when the entry is posted or sent for review.', SAVE_TIP_EN],
      },
    },
    hi: {
      title: 'एंट्री के नियम',
      description: 'हर तरह की एंट्री के लिए: क्या भरना ज़रूरी है, किस पर चेतावनी आए, क्या रुक जाए, और अपने आप आने वाला नैरेशन।',
      synonyms: ['वाउचर सेटिंग', 'voucher settings', 'नैरेशन ज़रूरी', 'auto narration', 'negative stock roko', 'क्रेडिट सीमा रोकें', 'पिछली दर'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “एंट्री के नियम”।',
          '“एंट्री का प्रकार” चुनें, जैसे सेल्स इनवॉइस या भुगतान।',
          'जो भरना ज़रूरी है उस पर टिक करें, और चाहें तो “अपने आप आने वाला नैरेशन” लिखें।',
          'हर जाँच के लिए “चलने दें”, “चेतावनी दें” या “रोक दें” चुनें।',
          '“बदलाव सहेजें” दबाएँ।',
        ],
        tips: ['ड्राफ़्ट हमेशा सहेजा जाता है। नियम पोस्ट करते या समीक्षा में भेजते समय लगते हैं।', SAVE_TIP_HI],
      },
    },
  }),
  e({
    id: 'web.settings.printing',
    route: '/settings/printing',
    allOf: SV,
    related: ['web.settings.documents', 'web.banking.bankAccounts'],
    en: {
      title: 'Printing',
      description: 'Design your invoice: layout, colour, what to print, logo, bank details, terms and footer, with a live preview.',
      synonyms: ['invoice designer', 'design invoice', 'invoice template', 'invoice format', 'invoice colour', 'change invoice look', 'invoice theme', 'invoice print settings', 'bank details on invoice', 'terms on invoice', 'invoice layout', 'paper size', 'invoice logo', 'print settings', 'upi id', 'upi qr code', 'qr code on invoice', 'scan to pay'],
      guide: {
        steps: [
          'Open Settings, then Printing.',
          'Under Design, pick a layout, a colour, the text size and what to print. The preview changes as you choose.',
          'Choose the Paper size and whether to Show the company logo.',
          'Under Payment, show your bank details and type your UPI ID to print a scan-to-pay code on unpaid invoices.',
          'Type Terms and conditions and Footer text.',
          'Choose Save changes.',
        ],
        tips: ['Text fields show how many characters are left.', SAVE_TIP_EN],
      },
    },
    hi: {
      title: 'प्रिंटिंग',
      description: 'प्रिंट या PDF में दस्तावेज़ कैसे दिखें: लोगो, बैंक विवरण, शर्तें और फ़ुटर।',
      synonyms: ['इनवॉइस डिज़ाइन', 'invoice design', 'बिल का फ़ॉर्मेट', 'इनवॉइस का रंग', 'इनवॉइस प्रिंट', 'invoice print settings', 'bank details invoice par', 'print setting', 'upi id', 'यूपीआई कोड', 'qr code on invoice', 'scan to pay'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “प्रिंटिंग”।',
          'डिज़ाइन में लेआउट, रंग, अक्षरों का आकार और क्या छापना है चुनें। बगल की झलक साथ-साथ बदलती है।',
          '“कागज़ का आकार” चुनें और तय करें कि “कंपनी का लोगो दिखाएँ” चाहिए या नहीं।',
          'भुगतान में बैंक विवरण दिखाएँ, और बिना भुगतान वाले इनवॉइस पर स्कैन कोड छापने के लिए UPI ID लिखें।',
          '“नियम और शर्तें” और “फ़ुटर का टेक्स्ट” लिखें।',
          '“बदलाव सहेजें” दबाएँ।',
        ],
        tips: ['टेक्स्ट खानों में बचे अक्षर दिखते हैं।', SAVE_TIP_HI],
      },
    },
  }),
  e({
    id: 'web.settings.signature',
    route: '/settings/printing?view=signature',
    allOf: SV,
    related: ['web.settings.printing'],
    en: {
      title: 'Signature on documents',
      description: 'Put a picture of your signature on what you print, and sign the PDF with a certificate.',
      synonyms: ['signature', 'digital signature', 'DSC', 'sign invoice', 'authorised signatory', 'signature image', 'pfx certificate', 'sign pdf', 'stamp on invoice'],
      guide: {
        steps: [
          'Open Settings, then Printing, and find Signature on documents.',
          'Choose Add signature and pick a picture of the signature.',
          'To sign the PDF itself, choose Add certificate, pick the .pfx or .p12 file and type its password.',
          'Print any issued document. The signature is on it.',
        ],
        tips: ['Drafts and cancelled documents are never signed.', 'A certificate on a USB token cannot be used here.'],
      },
    },
    hi: {
      title: 'दस्तावेज़ों पर हस्ताक्षर',
      description: 'प्रिंट पर अपने हस्ताक्षर का चित्र लगाएँ और PDF पर सर्टिफ़िकेट से हस्ताक्षर करें।',
      synonyms: ['हस्ताक्षर', 'डिजिटल हस्ताक्षर', 'dsc', 'invoice par sign', 'digital signature lagana', 'साइन', 'signature photo'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “प्रिंटिंग”, और “दस्तावेज़ों पर हस्ताक्षर” देखें।',
          '“हस्ताक्षर जोड़ें” दबाएँ और हस्ताक्षर का चित्र चुनें।',
          'PDF पर ही हस्ताक्षर के लिए “सर्टिफ़िकेट जोड़ें” दबाएँ, .pfx या .p12 फ़ाइल चुनें और उसका पासवर्ड लिखें।',
          'कोई भी जारी दस्तावेज़ प्रिंट करें। हस्ताक्षर उस पर होगा।',
        ],
        tips: ['ड्राफ़्ट और रद्द दस्तावेज़ों पर हस्ताक्षर नहीं होता।', 'USB टोकन वाला सर्टिफ़िकेट यहाँ नहीं चलता।'],
      },
    },
  }),
  e({
    id: 'web.settings.review',
    route: '/settings/review',
    allOf: SV,
    related: ['web.home.approvals', 'web.home.submissions'],
    en: {
      title: 'Review policy',
      description: 'Whether entries need review before they post, and who reviews them.',
      synonyms: ['review policy', 'send to accountant', 'approval required', 'approval settings', 'review before posting'],
      guide: {
        steps: [
          'Open Settings, then Review.',
          'Under Review policy for this company, choose when review is needed.',
          'Open Advanced to set a different policy for one document type.',
          'Confirm the change when asked.',
        ],
        tips: ['Inherit means the company policy applies.', 'The Currently applies column shows what is in force.'],
      },
    },
    hi: {
      title: 'समीक्षा नीति',
      description: 'पोस्ट होने से पहले एंट्री की समीक्षा चाहिए या नहीं, और कौन करेगा।',
      synonyms: ['समीक्षा नीति', 'approval required', 'accountant ko bhejo', 'review policy'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “समीक्षा”।',
          '“इस कंपनी की समीक्षा नीति” में चुनें कि समीक्षा कब चाहिए।',
          'किसी एक दस्तावेज़ प्रकार की अलग नीति के लिए “उन्नत” खोलें।',
          'पूछे जाने पर बदलाव की पुष्टि करें।',
        ],
        tips: ['“कंपनी जैसी” का मतलब कंपनी की नीति लागू है।', '“अभी लागू” कॉलम में लागू नीति दिखती है।'],
      },
    },
  }),
  e({
    id: 'web.settings.approvalRules',
    route: '/settings/approval-rules',
    allOf: SV,
    related: ['web.settings.review', 'web.home.approvals'],
    en: {
      title: 'Approval rules',
      description: 'Ask for one or more approvals, by amount and document type, before a document posts.',
      synonyms: ['approval levels', 'two level approval', 'approval limit', 'approval chain', 'payment approval limit'],
      guide: {
        steps: [
          'Open Settings, then Approval rules.',
          'Choose New rule and give it a name.',
          'Pick the document type and the amounts it covers.',
          'Add one role per level, in the order they approve, then save.',
        ],
        tips: ['Each level needs a different person.', 'Documents already waiting keep the levels they were submitted with.'],
      },
    },
    hi: {
      title: 'मंज़ूरी नियम',
      description: 'दस्तावेज़ पोस्ट होने से पहले राशि और प्रकार के अनुसार एक या अधिक मंज़ूरियाँ माँगें।',
      synonyms: ['मंज़ूरी के स्तर', 'approval level', 'do level ki manzoori', 'approval limit'],
      guide: {
        steps: [
          'सेटिंग खोलें, फिर मंज़ूरी नियम।',
          'नया नियम चुनें और उसे नाम दें।',
          'दस्तावेज़ प्रकार और राशि सीमा चुनें।',
          'हर स्तर के लिए क्रम से एक भूमिका जोड़ें, फिर सहेजें।',
        ],
        tips: ['हर स्तर पर अलग व्यक्ति चाहिए।', 'पहले से प्रतीक्षा में दस्तावेज़ अपने पुराने स्तर रखते हैं।'],
      },
    },
  }),
  e({
    id: 'web.settings.numbering',
    route: '/settings/numbering',
    allOf: SV,
    related: ['web.settings.documents', 'web.accounting.settings'],
    en: {
      title: 'Numbering',
      description: 'Prefix, digits and start number for invoices, bills, vouchers and other documents.',
      synonyms: ['invoice numbering', 'number series', 'voucher numbering', 'prefix', 'invoice number format', 'bill number series'],
      guide: {
        steps: [
          'Open Settings, then Numbering.',
          'Pick the Financial year.',
          'Find the document, such as Sales invoice, and edit its Prefix, Digits and Start number.',
          'Check the Next number preview.',
          'Choose Save changes.',
        ],
        tips: ['GST documents are limited to 16 characters.', 'A closed financial year cannot be edited.'],
      },
    },
    hi: {
      title: 'नंबरिंग',
      description: 'इनवॉइस, बिल, वाउचर और अन्य दस्तावेज़ों का प्रीफ़िक्स, अंक और शुरुआती नंबर।',
      synonyms: ['इनवॉइस नंबर', 'number series', 'invoice number format', 'नंबर सीरीज़'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “नंबरिंग”।',
          '“वित्त वर्ष” चुनें।',
          'दस्तावेज़ चुनें, जैसे “बिक्री इनवॉइस”, और उसका “प्रीफ़िक्स”, “अंक” और “शुरू का नंबर” बदलें।',
          '“अगला नंबर” का पूर्वावलोकन जाँचें।',
          '“बदलाव सहेजें” दबाएँ।',
        ],
        tips: ['GST दस्तावेज़ 16 अक्षर तक सीमित हैं।', 'बंद वित्त वर्ष बदला नहीं जा सकता।'],
      },
    },
  }),
  e({
    id: 'web.settings.ticker',
    route: '/settings/features?feature=ticker',
    allOf: SV,
    related: ['web.settings.features', 'web.home.dashboard', 'web.tds.home'],
    en: {
      title: 'Ticker (moving figures)',
      description: 'A thin strip under the top bar that shows cash, bank, late payments, tax dates and low stock, moving along.',
      synonyms: ['ticker', 'scrolling bar', 'running text', 'moving strip', 'news ticker', 'live figures', 'marquee'],
      guide: {
        steps: [
          'Open Settings, then Features.',
          'Switch on Moving figures under the top bar (ticker).',
          'Choose Save changes. The strip appears on every page of this company.',
          'Choose a figure in the strip to open its page. Point at the strip, or use its button, to stop it.',
        ],
        tips: ['Each person sees only the figures their role may see.', 'The strip stands still for anyone who asked their computer for less motion.', SAVE_TIP_EN],
      },
    },
    hi: {
      title: 'टिकर (चलते आँकड़े)',
      description: 'ऊपरी पट्टी के नीचे एक पतली पट्टी, जिसमें नकद, बैंक, देरी वाले भुगतान, टैक्स की तारीखें और कम स्टॉक चलते रहते हैं।',
      synonyms: ['टिकर', 'चलती पट्टी', 'chalti patti', 'ticker', 'scrolling patti', 'चलते आँकड़े'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “सुविधाएँ”।',
          '“ऊपरी पट्टी के नीचे चलते आँकड़े (टिकर)” चालू करें।',
          '“बदलाव सहेजें” दबाएँ। पट्टी इस कंपनी के हर पेज पर दिखेगी।',
          'किसी आँकड़े को दबाकर उसका पेज खोलें। पट्टी रोकने के लिए उस पर माउस रखें या उसका बटन दबाएँ।',
        ],
        tips: ['हर व्यक्ति को वही आँकड़े दिखते हैं जो उसकी भूमिका देख सकती है।', SAVE_TIP_HI],
      },
    },
  }),
  e({
    id: 'web.settings.features',
    route: '/settings/features',
    allOf: SV,
    related: ['web.sales.quotations', 'web.sales.orders', 'web.inventory.godowns'],
    en: {
      title: 'Feature settings',
      description: 'Turn optional features on or off, such as quotations, sales orders and recurring invoices.',
      synonyms: ['turn on quotations', 'enable sales orders', 'modules on off', 'optional features', 'enable feature', 'switch features'],
      guide: {
        steps: [
          'Open Settings, then Features.',
          'Find the feature, for example Sales orders.',
          'Switch it on or off. A note shows whether it is on by default.',
          'Choose Save changes. The menu updates.',
        ],
        tips: ['Turning a feature off hides it. Existing documents are kept.', SAVE_TIP_EN],
      },
    },
    hi: {
      title: 'फीचर सेटिंग',
      description: 'वैकल्पिक सुविधाएँ चालू या बंद करें, जैसे कोटेशन, सेल्स ऑर्डर और आवर्ती इनवॉइस।',
      synonyms: ['फीचर चालू बंद', 'quotation on karo', 'feature on off', 'modules on off'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “सुविधाएँ”।',
          'सुविधा खोजें, जैसे “बिक्री ऑर्डर”।',
          'उसे चालू या बंद करें। नोट बताता है कि वह डिफ़ॉल्ट रूप से चालू है या नहीं।',
          '“बदलाव सहेजें” दबाएँ। मेन्यू बदल जाता है।',
        ],
        tips: ['सुविधा बंद करने से वह छिप जाती है। पुराने दस्तावेज़ रहते हैं।', SAVE_TIP_HI],
      },
    },
  }),
  e({
    id: 'web.settings.inventory',
    route: '/settings/inventory',
    allOf: ['inventory.view'],
    featureGate: 'inventory',
    related: ['web.inventory.stock', 'web.inventory.godowns'],
    en: {
      title: 'Inventory settings',
      description: 'How stock is valued in each financial year: FIFO or weighted average.',
      synonyms: ['valuation method', 'stock valuation method', 'FIFO', 'weighted average', 'inventory settings', 'costing method'],
      guide: {
        steps: [
          'Open Settings, then Inventory.',
          'Find the financial year in the table.',
          'Pick the Method for that year from the list.',
          'Confirm Change method in the dialog.',
        ],
        tips: ['A year with stock movements or a closed period is locked.', 'The Source column shows whether it was set, inherited or default.'],
      },
    },
    hi: {
      title: 'इन्वेंटरी सेटिंग',
      description: 'हर वित्त वर्ष में स्टॉक की कीमत कैसे लगे: FIFO या भारित औसत।',
      synonyms: ['valuation method', 'स्टॉक मूल्यांकन विधि', 'fifo', 'costing method'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “इन्वेंटरी”।',
          'तालिका में वित्त वर्ष खोजें।',
          'सूची से उस साल की “तरीका” चुनें।',
          'डायलॉग में “तरीका बदलें” से पुष्टि करें।',
        ],
        tips: ['जिस साल में स्टॉक हलचल हो या अवधि बंद हो, वह लॉक रहता है।', '“स्रोत” कॉलम बताता है कि विधि चुनी, विरासत में मिली या डिफ़ॉल्ट है।'],
      },
    },
  }),
  e({
    id: 'web.settings.language',
    route: '/settings/language',
    allOf: SV,
    related: ['web.settings.documents'],
    en: {
      title: 'Document language',
      description: "The language of this company's documents, such as invoices.",
      synonyms: ['language', 'document language', 'change language', 'invoice in hindi', 'default language'],
      guide: {
        steps: [
          'Open Settings, then Language.',
          'Pick the Default language.',
          'Choose Save changes.',
        ],
        tips: ['This is for documents. Your own screen language is set from your profile.'],
      },
    },
    hi: {
      title: 'दस्तावेज़ की भाषा',
      description: 'इस कंपनी के दस्तावेज़ों, जैसे इनवॉइस, की भाषा।',
      synonyms: ['भाषा', 'language badlo', 'invoice hindi mein', 'भाषा बदलें'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “भाषा”।',
          '“डिफ़ॉल्ट भाषा” चुनें।',
          '“बदलाव सहेजें” दबाएँ।',
        ],
        tips: ['यह दस्तावेज़ों के लिए है। आपकी स्क्रीन की भाषा प्रोफ़ाइल से बदलती है।'],
      },
    },
  }),
  e({
    id: 'web.documents.history',
    kind: 'action',
    route: '/sales/invoices?history=1',
    allOf: ['sales.view', 'audit.view'],
    related: ['web.settings.audit'],
    en: {
      title: 'Document history',
      description: 'See every recorded change to an invoice, bill, credit or debit note, receipt, payment or expense, and who made it.',
      synonyms: [
        'document history',
        'invoice history',
        'change history of a bill',
        'who edited this invoice',
        'record history',
        'who changed this bill',
        'history of an expense',
      ],
      guide: {
        steps: [
          'Open the invoice, bill, note, receipt, payment or expense.',
          'Choose History in the page header.',
          'Read the timeline, newest first, with the user and time of each change.',
          'Choose Show changes on an entry to see each field before and after.',
          'Choose Open in Audit log to see the same record in the full log.',
        ],
        tips: ['History appears only for people who can view the Audit log.', 'Changes made during review are shown in the review panel.'],
      },
    },
    hi: {
      title: 'दस्तावेज़ इतिहास',
      description: 'इनवॉइस, बिल, क्रेडिट या डेबिट नोट, रसीद, भुगतान या ख़र्च में दर्ज हर बदलाव और उसे किसने किया, देखें।',
      synonyms: ['दस्तावेज़ इतिहास', 'इनवॉइस में किसने बदला', 'इनवॉइस का इतिहास', 'बिल का बदलाव इतिहास', 'document history', 'kisne badla'],
      guide: {
        steps: [
          'इनवॉइस, बिल, नोट, रसीद, भुगतान या ख़र्च खोलें।',
          'पेज के ऊपर “इतिहास” दबाएँ।',
          'हर बदलाव का यूज़र और समय सबसे नए से पहले देखें।',
          'किसी प्रविष्टि पर “बदलाव दिखाएँ” दबाकर हर फ़ील्ड का पहले और बाद का मान देखें।',
          'पूरे लॉग में वही रिकॉर्ड देखने के लिए “ऑडिट लॉग में खोलें” दबाएँ।',
        ],
        tips: ['“इतिहास” उन्हीं को दिखता है जो ऑडिट लॉग देख सकते हैं।', 'समीक्षा के दौरान हुए बदलाव समीक्षा पैनल में दिखते हैं।'],
      },
    },
  }),
  e({
    id: 'web.settings.refer',
    route: '/settings/refer',
    allOf: SV,
    clientSideOnly: true,
    related: ['web.settings.billing'],
    en: {
      title: 'Refer and earn',
      description: 'Share your code with another business. You both get money off your bills.',
      synonyms: ['referral', 'referral code', 'invite a friend', 'refer a friend', 'discount on my bill', 'money off', 'reward', 'recommend', 'promo code'],
      guide: {
        steps: [
          'Open Settings, then Refer and earn.',
          'Copy your code, or choose Share on WhatsApp.',
          'When the new customer pays their first bill, you get money off your next bill.',
          'New here yourself? Enter the code of the one who told you, before your first payment.',
        ],
        tips: ['It is money off your bills only, never cash.', 'The page is there while the offer is running and you pay us directly.'],
      },
    },
    hi: {
      title: 'रेफ़र करें और कमाएँ',
      description: 'अपना कोड दूसरे व्यापार को दें। आप दोनों को बिल पर छूट मिलती है।',
      synonyms: ['रेफ़रल', 'रेफ़रल कोड', 'दोस्त को बुलाएँ', 'बिल पर छूट', 'इनाम', 'referral', 'refer a friend', 'promo code'],
      guide: {
        steps: [
          'सेटिंग्स खोलें, फिर रेफ़र करें और कमाएँ।',
          'अपना कोड कॉपी करें, या WhatsApp पर भेजें चुनें।',
          'नया ग्राहक पहला बिल चुकाएगा तो आपके अगले बिल पर छूट मिलेगी।',
          'आप खुद नए हैं? पहले भुगतान से पहले बताने वाले का कोड डालें।',
        ],
        tips: ['यह सिर्फ़ बिल पर छूट है, नकद नहीं।', 'यह पेज तब दिखता है जब ऑफ़र चालू हो और आप हमें सीधे भुगतान करते हों।'],
      },
    },
  }),
  e({
    id: 'web.settings.billing',
    route: '/settings/billing',
    allOf: SV,
    clientSideOnly: true,
    related: ['web.settings.users'],
    en: {
      title: 'Plan and billing',
      description: 'Your plan, how much of it you use, and the bills for it.',
      synonyms: ['my plan', 'subscription', 'upgrade plan', 'pay for the app', 'free trial', 'subscription bill', 'plan limits', 'cancel subscription'],
      guide: {
        steps: [
          'Open Settings, then Plan and billing.',
          'See your plan, how long it runs and what you have used this month.',
          'To change plan, choose one under Plans you can choose.',
          'Pay an open bill with the bank details shown, or with Pay now when it is there.',
        ],
        tips: ['If the plan stops, you can still read and export everything.'],
      },
    },
    hi: {
      title: 'प्लान और बिलिंग',
      description: 'आपका प्लान, उसका कितना इस्तेमाल हुआ, और उसके बिल।',
      synonyms: ['मेरा प्लान', 'सब्सक्रिप्शन', 'प्लान बढ़ाएँ', 'मुफ़्त ट्रायल', 'subscription', 'upgrade plan'],
      guide: {
        steps: [
          'सेटिंग्स खोलें, फिर प्लान और बिलिंग।',
          'अपना प्लान, उसकी अवधि और इस महीने का इस्तेमाल देखें।',
          'प्लान बदलने के लिए "प्लान जो आप चुन सकते हैं" में से एक चुनें।',
          'दिखाई गई बैंक जानकारी से खुला बिल चुकाएँ, या “अभी भुगतान करें” हो तो उससे।',
        ],
        tips: ['प्लान रुक जाए तब भी आप सब कुछ देख और एक्सपोर्ट कर सकते हैं।'],
      },
    },
  }),
  e({
    id: 'web.settings.audit',
    route: '/settings/audit',
    allOf: ['audit.view'],
    related: ['web.settings.users', 'web.settings.access', 'web.documents.history'],
    en: {
      title: 'Audit log',
      description: 'Every change made in this company, who made it and when, with the before and after of each field.',
      synonyms: [
        'audit log',
        'audit trail',
        'change history',
        'edit log',
        'who changed what',
        'who deleted',
        'history of changes',
        'user activity',
        'log of changes',
        'Companies Act audit trail',
      ],
      guide: {
        steps: [
          'Open Settings, then Audit log.',
          'Pick the dates. The last 30 days show by default.',
          'Narrow the list by user, area, action or record.',
          'Open an entry to see each field before and after.',
          'Choose Export to download the filtered list for your working papers.',
        ],
        tips: ['Entries cannot be edited or deleted.'],
      },
    },
    hi: {
      title: 'ऑडिट लॉग',
      description: 'इस कंपनी में हुआ हर बदलाव, किसने किया और कब, हर फ़ील्ड के पहले और बाद के मान के साथ।',
      synonyms: ['ऑडिट लॉग', 'ऑडिट ट्रेल', 'बदलाव का इतिहास', 'किसने क्या बदला', 'audit trail', 'kisne kya badla'],
      guide: {
        steps: [
          '“सेटिंग” खोलें, फिर “ऑडिट लॉग”।',
          'तारीखें चुनें। डिफ़ॉल्ट में पिछले 30 दिन दिखते हैं।',
          'यूज़र, क्षेत्र, कार्रवाई या रिकॉर्ड से सूची छाँटें।',
          'किसी प्रविष्टि को खोलकर हर फ़ील्ड का पहले और बाद का मान देखें।',
          'अपने काग़ज़ात के लिए छँटी सूची डाउनलोड करने को “एक्सपोर्ट” दबाएँ।',
        ],
        tips: ['प्रविष्टियाँ बदली या हटाई नहीं जा सकतीं।'],
      },
    },
  }),
  webEntry({
    id: 'web.settings.roles',
    category: 'settings',
    route: '/settings/roles',
    allOf: ['roles.view'],
    related: ['web.settings.users', 'web.settings.approvalRules'],
    en: {
      title: 'Roles',
      description: 'See what each role allows, and make your own roles for the people in your company.',
      synonyms: ['custom role', 'make a role', 'copy a role', 'role permissions', 'restrict user access', 'who can see what'],
      guide: {
        steps: [
          'Open Settings, then Roles.',
          'Find a ready-made role close to what you need and choose Copy.',
          'Give it a name, then tick or clear what people can do.',
          'Save, then open Settings, Users and give the role to a person.',
        ],
        tips: ['You can only give rights that you have yourself.', 'A change to a role reaches everyone who has it at once.'],
      },
    },
    hi: {
      title: 'भूमिकाएँ',
      description: 'देखें हर भूमिका से क्या हो सकता है, और अपनी कंपनी के लोगों के लिए अपनी भूमिकाएँ बनाएँ।',
      synonyms: ['अपनी भूमिका बनाएँ', 'भूमिका के अधिकार', 'naya role banao', 'role copy karo', 'kaun kya dekh sakta hai'],
      guide: {
        steps: [
          'सेटिंग खोलें, फिर भूमिकाएँ।',
          'ज़रूरत के करीब की भूमिका ढूँढें और कॉपी करें चुनें।',
          'नाम दें, फिर तय करें लोग क्या कर सकते हैं।',
          'सहेजें, फिर सेटिंग में उपयोगकर्ता खोलकर किसी को यह भूमिका दें।',
        ],
        tips: ['आप केवल वही अधिकार दे सकते हैं जो आपके पास हैं।', 'भूमिका का बदलाव उसे रखने वाले सभी लोगों पर तुरंत लागू होता है।'],
      },
    },
  }),
];
