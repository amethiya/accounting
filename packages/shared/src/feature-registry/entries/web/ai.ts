import { webEntry } from './define.js';

const ON_EN = 'You see this once your administrator has switched AI help on and your plan includes it.';
const ON_HI = 'यह तब दिखता है जब एडमिन ने एआई मदद चालू की हो और आपके प्लान में हो।';

/** M57: help from an outside AI. It suggests; a person checks and saves. */
export const aiEntries = [
  webEntry({
    id: 'web.ai.bill_read',
    kind: 'action',
    category: 'purchases',
    route: '/purchase/bills/new?fill=ai',
    allOf: ['purchase.view', 'purchase.create', 'portal.view'],
    related: ['web.purchases.bill.create', 'web.home.papers'],
    en: {
      title: 'Read a bill with AI',
      description: 'Choose a photo or PDF of a supplier bill and the form fills itself in. You check and save.',
      synonyms: ['scan bill', 'bill photo to entry', 'read invoice', 'auto fill bill', 'ocr bill', 'ai bill entry', 'extract bill'],
      guide: {
        steps: ['Open New purchase bill.', 'Under Fill in with AI, choose a bill, or read the paper that is open beside the form.', 'Wait about half a minute.', 'Compare every value with the bill and put right what is wrong.', 'Save the draft, or save and post.'],
        tips: ['AI never saves a bill by itself.', 'The paper is kept with the papers of that month.', ON_EN],
      },
    },
    hi: {
      title: 'एआई से बिल पढ़ें',
      description: 'सप्लायर के बिल की फ़ोटो या PDF चुनें और फ़ॉर्म अपने आप भर जाता है। आप जाँचकर सहेजें।',
      synonyms: ['बिल स्कैन करो', 'photo se bill bharo', 'bill padho', 'ai se bill entry'],
      guide: {
        steps: ['“नया बिल” खोलें।', '“एआई से भरें” में बिल चुनें, या फ़ॉर्म के बगल में खुला कागज़ पढ़वाएँ।', 'लगभग आधा मिनट रुकें।', 'हर चीज़ बिल से मिलाएँ और गलती ठीक करें।', 'ड्राफ़्ट सहेजें, या सहेजकर पोस्ट करें।'],
        tips: ['एआई खुद कभी बिल नहीं सहेजता।', ON_HI],
      },
    },
  }),
  webEntry({
    id: 'web.ai.sale_words',
    kind: 'action',
    category: 'sales',
    route: '/sales/invoices/new?fill=ai',
    allOf: ['sales.view', 'sales.create'],
    related: ['web.sales.invoice.create', 'web.ai.bill_read'],
    en: {
      title: 'Make a bill by typing or speaking',
      description: 'Say what you sold in one sentence, in English or Hindi, and the invoice fills itself in.',
      synonyms: ['voice bill', 'speak a bill', 'dictate invoice', 'talk to make bill', 'bill by voice', 'quick bill with ai'],
      guide: {
        steps: ['Open New invoice.', 'Under Fill in with AI, type what you sold, such as 20 bags of cement to Ramesh, 380 each.', 'To speak, press the microphone on your phone\'s keyboard.', 'Press Fill in the form.', 'Check the customer, items and tax, then save.'],
        tips: ['Name the customer, the quantity and the price.', 'AI never saves an invoice by itself.', ON_EN],
      },
    },
    hi: {
      title: 'लिखकर या बोलकर बिल बनाएँ',
      description: 'एक वाक्य में हिन्दी या अंग्रेज़ी में बताएँ क्या बेचा, और बिल अपने आप भर जाता है।',
      synonyms: ['बोलकर बिल', 'bolkar bill banao', 'voice se bill', 'awaaz se invoice'],
      guide: {
        steps: ['“नया इनवॉइस” खोलें।', '“एआई से भरें” में लिखें क्या बेचा, जैसे रमेश को 20 बोरी सीमेंट, 380 प्रति बोरी।', 'बोलने के लिए फ़ोन के कीबोर्ड पर माइक दबाएँ।', '“फ़ॉर्म भरें” दबाएँ।', 'ग्राहक, आइटम और टैक्स जाँचकर सहेजें।'],
        tips: ['ग्राहक का नाम, मात्रा और कीमत बताएँ।', ON_HI],
      },
    },
  }),
  webEntry({
    id: 'web.ai.bank_lines',
    kind: 'action',
    category: 'banking',
    route: '/statement/transactions?assignment=unassigned',
    allOf: ['statement.view', 'statement.edit'],
    related: ['web.statement.transactions', 'web.statement.rules'],
    en: {
      title: 'Sort bank lines with AI',
      description: 'AI suggests who each bank line without a name belongs to. You tick the right ones.',
      synonyms: ['categorise bank transactions', 'match bank entries', 'ai bank sorting', 'who paid me', 'auto name bank lines'],
      guide: {
        steps: ['Open Statement, then Transactions, and choose the lines without a name.', 'Press Sort with AI.', 'Look at each suggestion. The sure ones are ticked for you.', 'Press Place. Post the lines afterwards as usual.'],
        tips: ['Nothing is posted by this.', 'For lines that come every month, a bank rule is free and always the same.', ON_EN],
      },
    },
    hi: {
      title: 'एआई से बैंक पंक्तियाँ छाँटें',
      description: 'जिन बैंक पंक्तियों में नाम नहीं है, एआई बताता है वे किसकी हैं। आप सही पर टिक करें।',
      synonyms: ['bank entry chhanto', 'paisa kisne bheja', 'ai se bank line', 'बैंक एंट्री मिलाओ'],
      guide: {
        steps: ['“बैंक स्टेटमेंट” में “लेनदेन” खोलें और बिना नाम वाली पंक्तियाँ चुनें।', '“एआई से छाँटें” दबाएँ।', 'हर सुझाव देखें। पक्के वाले पहले से टिक हैं।', '“पंक्तियाँ रखें” दबाएँ। पोस्ट बाद में हमेशा की तरह करें।'],
        tips: ['इससे कुछ पोस्ट नहीं होता।', ON_HI],
      },
    },
  }),
  webEntry({
    id: 'web.ai.books_check',
    category: 'accounting',
    route: '/accounting/books-check',
    allOf: ['accounting.view', 'reports.view'],
    related: ['web.practice.review'],
    en: {
      title: 'Check the books with AI',
      description: 'AI looks over one month for bills entered twice, odd amounts and wrong tax. It changes nothing.',
      synonyms: ['find mistakes', 'duplicate bills', 'error check', 'audit my books', 'wrong gst rate', 'unusual entries', 'check mistakes'],
      guide: {
        steps: ['Open Accounting, then Check with AI.', 'Choose the month and press Check this month.', 'Read each point and open the entry it names.', 'Put it right in the entry itself, if it is a mistake.'],
        tips: ['AI can be wrong and can miss things. It does not replace your own look.', ON_EN],
      },
    },
    hi: {
      title: 'एआई से बही जाँचें',
      description: 'एआई एक महीने में दो बार डाले गए बिल, अजीब रकम और गलत टैक्स ढूँढता है। यह कुछ नहीं बदलता।',
      synonyms: ['गलती ढूँढो', 'galti dhundo', 'double bill', 'books check karo'],
      guide: {
        steps: ['“लेखा” में “एआई से जाँचें” खोलें।', 'महीना चुनें और “यह महीना जाँचें” दबाएँ।', 'हर बात पढ़ें और उसकी एंट्री खोलें।', 'गलती हो तो उसी एंट्री में ठीक करें।'],
        tips: ['एआई गलत हो सकता है। अपनी जाँच भी करें।', ON_HI],
      },
    },
  }),
  webEntry({
    id: 'web.ai.client_question',
    kind: 'action',
    category: 'practice',
    route: '/practice/overview?ask=ai',
    mode: 'practice',
    allOf: ['company.view'],
    related: ['web.practice.overview', 'web.practice.papers.months'],
    en: {
      title: 'Ask about your clients',
      description: 'Ask in your own words, such as who has not sent December bills, and get a list to open.',
      synonyms: ['ask which client has not sent bills', 'pending clients', 'which clients are late', 'question about clients', 'find clients with ai'],
      guide: {
        steps: ['Open the client overview.', 'Type your question under Ask about your clients, or press an example.', 'Read above the list how your question was understood.', 'Press a client to open its books.'],
        tips: ['It only reads. It answers about papers, returns, reviews, requests, tasks and statements, not about money.', ON_EN],
      },
    },
    hi: {
      title: 'अपने क्लाइंट के बारे में पूछें',
      description: 'अपने शब्दों में पूछें, जैसे दिसंबर के बिल किसने नहीं भेजे, और खोलने लायक सूची पाएँ।',
      synonyms: ['bill kisne nahi bheje', 'kaunse client late hain', 'client ke baare mein pucho', 'क्लाइंट से जुड़ा सवाल'],
      guide: {
        steps: ['“क्लाइंट ओवरव्यू” खोलें।', 'अपना सवाल लिखें या उदाहरण दबाएँ।', 'सूची के ऊपर देखें कि सवाल कैसे समझा गया।', 'क्लाइंट दबाकर उसकी बही खोलें।'],
        tips: ['यह सिर्फ़ पढ़ता है।', ON_HI],
      },
    },
  }),
  webEntry({
    id: 'web.ai.reminder_text',
    kind: 'action',
    category: 'sales',
    route: '/outstanding/receivables?remind=ai',
    allOf: ['reports.view', 'sales.share'],
    related: ['web.reports.receivables'],
    en: {
      title: 'Write a payment reminder with AI',
      description: 'AI writes the reminder in your customer\'s language. You read it, change it and press Send.',
      synonyms: ['reminder in gujarati', 'reminder in hindi', 'draft payment message', 'collection message', 'write reminder for me'],
      guide: {
        steps: ['Open Receivables and choose Send reminder for a customer.', 'Choose the language and the tone.', 'Press Write it for me.', 'Read the text and change what you like.', 'Press Send.'],
        tips: ['The customer\'s name and the amount are not sent to the AI company.', ON_EN],
      },
    },
    hi: {
      title: 'एआई से भुगतान की याद लिखवाएँ',
      description: 'एआई आपके ग्राहक की भाषा में याद लिखता है। आप पढ़ें, बदलें और भेजें।',
      synonyms: ['yaad dilane ka message', 'payment reminder likho', 'udhaar ka message', 'याद का मैसेज'],
      guide: {
        steps: ['ग्राहक की रिमाइंडर विंडो खोलें।', 'भाषा और लहजा चुनें।', '“मेरे लिए लिखें” दबाएँ।', 'पढ़ें और जो चाहें बदलें।', '“भेजें” दबाएँ।'],
        tips: ['ग्राहक का नाम और रकम एआई कंपनी को नहीं जाते।', ON_HI],
      },
    },
  }),
  webEntry({
    id: 'web.ai.business_note',
    kind: 'action',
    category: 'home',
    route: '/?note=ai',
    allOf: ['company.view'],
    related: ['web.home.dashboard'],
    en: {
      title: 'My business in simple words',
      description: 'Last month in a few plain sentences, in English or Hindi.',
      synonyms: ['explain my business', 'explain my numbers', 'monthly summary', 'how is my business doing', 'simple report'],
      guide: {
        steps: ['Open Home.', 'Under My business in simple words choose English or Hindi.', 'Press Tell me about last month.'],
        tips: ['Every figure comes from your books.', ON_EN],
      },
    },
    hi: {
      title: 'मेरा कारोबार आसान शब्दों में',
      description: 'पिछला महीना कुछ आसान वाक्यों में, हिन्दी या अंग्रेज़ी में।',
      synonyms: ['mera dhandha kaisa hai', 'karobar ka haal', 'mahine ka hisaab', 'आसान रिपोर्ट'],
      guide: { steps: ['“होम” खोलें।', 'हिन्दी या अंग्रेज़ी चुनें।', '“पिछले महीने के बारे में बताएँ” दबाएँ।'], tips: ['हर आँकड़ा आपकी बही से है।', ON_HI] },
    },
  }),
  webEntry({
    id: 'web.ai.agreement',
    kind: 'action',
    category: 'settings',
    route: '/settings/company?show=ai',
    allOf: ['company.view', 'settings.view'],
    related: ['web.settings.company'],
    en: {
      title: 'Agree to AI help, or stop it',
      description: 'Decide whether papers and figures of this business may be sent to an AI company.',
      synonyms: ['ai permission', 'turn off ai', 'ai consent', 'data privacy ai', 'stop ai'],
      guide: {
        steps: ['Open Settings, then Company.', 'Go to AI help at the bottom.', 'Press Agree to AI help and tick the line, or press Stop AI help.'],
        tips: ['An accountant can agree only with the written permission of the business.', 'You can stop at any time.', ON_EN],
      },
    },
    hi: {
      title: 'एआई मदद के लिए हाँ कहें या बंद करें',
      description: 'तय करें कि इस व्यापार के कागज़ और आँकड़े एआई कंपनी को भेजे जा सकते हैं या नहीं।',
      synonyms: ['ai band karo', 'ai ki ijazat', 'ai permission dena', 'एआई बंद करो'],
      guide: { steps: ['“सेटिंग” में “कंपनी प्रोफ़ाइल” खोलें।', 'नीचे “एआई मदद” पर जाएँ।', 'हाँ कहें, या बंद करें।'], tips: ['इसे कभी भी बंद कर सकते हैं।', ON_HI] },
    },
  }),
];
