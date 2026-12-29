import type { SampleItem, SampleParty } from './sample-companies.js';

/**
 * What each sample company does besides plain buying and selling: its machines, staff, loan, workshop, exports and so on.
 * `sample-features.ts` enters it. As in `sample-companies.ts`, nothing here can belong to a real person or business.
 */
export type NewItem = Pick<SampleItem, 'name' | 'code' | 'hsn' | 'unit' | 'gst' | 'buy' | 'sell'>;

export interface SampleFacts {
  /** The boss, and the person who sends the papers. */
  owner: string;
  clerk: string;
  groups: Array<{ name: string; codes: string[] }>;
  category: string;
  agents: Array<{ name: string; percent: string }>;
  service: { name: string; sac: string; rate: number };
  /** Work done for a customer over some weeks. */
  project: { name: string; second: string; value: number; costs: number; note: string };
  people: Array<{ name: string; role: string; department: string; basic: number; hra: number; special: number }>;
  leads: Array<{ name: string; contact: string; city: string; source: string; value: number; note: string }>;
  loan: { name: string; lender: string; principal: number; rate: string; months: number };
  assets: Array<{ category: string; life: string; tax: string; name: string; cost: number; monthsAgo: number; where: string }>;
  /** Made in the company's own workshop. */
  made: { product: NewItem; quantity: number; needs: Array<{ item: NewItem | string; each: number }>; labour: number };
  /** Given to another workshop to finish. */
  jobWorker: SampleParty;
  jobWork: { product: NewItem; quantity: number; needs: Array<{ code: string; each: number }>; rate: number };
  /** Finished here for somebody else, with their material. */
  jobReceived: { material: NewItem; product: NewItem; quantity: number; rate: number };
  batch: { item: NewItem; lots: Array<{ code: string; quantity: number; expiresIn?: number }> };
  packing: { item: NewItem; forCode: string; perQuantity: string };
  barcode: { code: string; number: string };
  small: SampleParty & { udyam: string };
  abroad: { name: string; country: string; city: string; currency: string; rate: number; older: number; code: string; quantity: number; price: number; port: string };
  importer: { name: string; country: string; code: string; quantity: number; price: number };
  contractor: SampleParty & { work: string; amount: number };
  notice: { tax: string; subject: string; section: string; demand: string };
  /** Sold on online shops: item, city state, pieces. */
  online: Array<{ code: string; state: string; pieces: number }>;
  onlineShop: string;
  shares: Array<{ name: string; kind: string; quantity: number; buy: number; now: number }>;
  yard?: { seller: SampleParty; item: NewItem; bags: number; kgPerBag: number; pricePerQuintal: number };
  tradingAccounts: Array<{ name: string; codes: string[] }>;
  requisition: { title: string; code: string; quantity: number };
  questions: Array<{ kind: string; title: string; body: string }>;
}

export const SAMPLE_FACTS: Record<string, SampleFacts> = {
  'Suryoday Electricals': {
    owner: 'Vijay Suryavanshi',
    clerk: 'Test Customer',
    groups: [
      { name: 'Lighting', codes: ['EL-101', 'EL-102'] },
      { name: 'Wires and cables', codes: ['EL-201', 'EL-202'] },
      { name: 'Switches and protection', codes: ['EL-301', 'EL-302'] },
      { name: 'Fans', codes: ['EL-401'] },
    ],
    category: 'Fast moving',
    agents: [{ name: 'Mahesh Gaikwad', percent: '1.5' }, { name: 'Sunita Bhosale', percent: '2' }],
    service: { name: 'Electrical Fitting and Wiring Work', sac: '995461', rate: 650 },
    project: { name: 'Wiring for 12 flats, Greenfield Heights', second: 'Office lighting change, Kaveri Home Solutions', value: 185_000, costs: 96_000, note: 'Concealed wiring, switch boards and MCB boxes on three floors.' },
    people: [
      { name: 'Ganesh Jadhav', role: 'Shop manager', department: 'Shop', basic: 13_000, hra: 3_250, special: 1_750 },
      { name: 'Pooja Shinde', role: 'Billing clerk', department: 'Office', basic: 10_000, hra: 2_500, special: 1_000 },
      { name: 'Imran Shaikh', role: 'Electrician', department: 'Site work', basic: 10_500, hra: 2_000, special: 1_000 },
    ],
    leads: [
      { name: 'Hotel rewiring, 24 rooms', contact: 'Rohan Pawar', city: 'Lonavala', source: 'referral', value: 420_000, note: 'Wants the work finished before the April holidays.' },
      { name: 'LED lights for a school', contact: 'Meera Joshi', city: 'Pune', source: 'website', value: 95_000, note: 'Asked for the price of 300 tube lights with fitting.' },
      { name: 'Fans for a hostel', contact: 'Sagar Kale', city: 'Baramati', source: 'phone', value: 138_000, note: 'Comparing our price with two other shops.' },
      { name: 'Monthly supply to a builder', contact: 'Anita Deshpande', city: 'Pimpri', source: 'walk_in', value: 260_000, note: 'Needs 45 days to pay.' },
      { name: 'Temple festival lighting', contact: 'Vishnu Kulkarni', city: 'Satara', source: 'referral', value: 52_000, note: 'Went to a local shop.' },
    ],
    loan: { name: 'Delivery van loan', lender: 'HDFC Bank Vehicle Loans', principal: 420_000, rate: '9.75', months: 48 },
    assets: [
      { category: 'Vehicles', life: '8', tax: '15', name: 'Delivery van, 1 tonne', cost: 520_000, monthsAgo: 7, where: 'Budhwar Peth shop' },
      { category: 'Computers', life: '3', tax: '40', name: 'Billing computer and printer', cost: 58_000, monthsAgo: 6, where: 'Shop counter' },
      { category: 'Furniture and fittings', life: '10', tax: '10', name: 'Steel display racks', cost: 74_000, monthsAgo: 8, where: 'Hadapsar Warehouse' },
    ],
    made: {
      product: { name: 'Extension Board, 4 Way', code: 'EL-501', hsn: '8536', unit: 'NOS', gst: 18, buy: 290, sell: 445 },
      quantity: 60,
      needs: [{ item: 'EL-301', each: 4 }, { item: { name: 'Board Case, 4 Way', code: 'EL-591', hsn: '3926', unit: 'NOS', gst: 18, buy: 62, sell: 80 }, each: 1 }, { item: { name: 'Flexible Cable, 3 Core', code: 'EL-592', hsn: '8544', unit: 'MTR', gst: 18, buy: 34, sell: 46 }, each: 2 }],
      labour: 1_500,
    },
    jobWorker: { name: 'Shree Ganesh Winding Works', state: '27', pan: 'AAPFS0000W', city: 'Pune', pincode: '411019', creditDays: 15 },
    jobWork: { product: { name: 'MCB Box, 8 Way, Wired', code: 'EL-502', hsn: '8537', unit: 'NOS', gst: 18, buy: 1_450, sell: 1_990 }, quantity: 12, needs: [{ code: 'EL-302', each: 8 }], rate: 180 },
    jobReceived: { material: { name: 'Customer Panel Sheets', code: 'EL-593', hsn: '7326', unit: 'NOS', gst: 18, buy: 400, sell: 400 }, product: { name: 'Control Panel, Wired for Customer', code: 'EL-503', hsn: '8537', unit: 'NOS', gst: 18, buy: 0, sell: 0 }, quantity: 10, rate: 850 },
    batch: { item: { name: 'Inverter Battery 150 Ah', code: 'EL-601', hsn: '8507', unit: 'NOS', gst: 18, buy: 11_200, sell: 13_900 }, lots: [{ code: 'BT-2609', quantity: 6, expiresIn: 540 }, { code: 'BT-2611', quantity: 8, expiresIn: 600 }] },
    packing: { item: { name: 'Corrugated Box, Medium', code: 'PK-01', hsn: '4819', unit: 'NOS', gst: 18, buy: 24, sell: 30 }, forCode: 'EL-101', perQuantity: '50' },
    barcode: { code: 'EL-101', number: '2900000001015' },
    small: { name: 'Om Sai Plastic Mouldings', state: '27', pan: 'ABKPM0000S', city: 'Pune', pincode: '411062', creditDays: 45, udyam: 'UDYAM-MH-26-0000001' },
    abroad: { name: 'Al Noor Electrical Trading LLC', country: 'AE', city: 'Dubai', currency: 'AED', rate: 23.1, older: 22.9, code: 'EL-401', quantity: 10, price: 92, port: 'INNSA1' },
    importer: { name: 'Ningbo Lightparts Co', country: 'CN', code: 'EL-102', quantity: 60, price: 2.1 },
    contractor: { name: 'Patil Electrical Contractors', state: '27', pan: 'AFZPP0000C', city: 'Pune', pincode: '411028', creditDays: 15, work: 'Labour for the wiring at Greenfield Heights', amount: 64_000 },
    notice: { tax: 'gst', subject: 'GSTR-1 and GSTR-3B sales figures differ for August', section: 'ASMT-10', demand: '18450.00' },
    online: [{ code: 'EL-101', state: 'KARNATAKA', pieces: 12 }, { code: 'EL-101', state: 'MAHARASHTRA', pieces: 20 }, { code: 'EL-401', state: 'MAHARASHTRA', pieces: 2 }, { code: 'EL-102', state: 'GUJARAT', pieces: 6 }, { code: 'EL-301', state: 'KARNATAKA', pieces: 25 }],
    onlineShop: 'Amazon India',
    shares: [{ name: 'Nifty 50 Index Fund', kind: 'equity_fund', quantity: 400, buy: 212, now: 231 }, { name: 'Bharat Power Cables Ltd', kind: 'listed', quantity: 120, buy: 340, now: 372 }],
    tradingAccounts: [{ name: 'Lighting and fans', codes: ['EL-101', 'EL-102', 'EL-401'] }, { name: 'Wires and switches', codes: ['EL-201', 'EL-202', 'EL-301', 'EL-302'] }],
    requisition: { title: 'Fans for the summer stock', code: 'EL-401', quantity: 40 },
    questions: [
      { kind: 'document', title: 'Rent agreement for the Hadapsar warehouse', body: 'Please send the signed agreement. We need it for the tax papers.' },
      { kind: 'query', title: 'What was the cash of 12,000 for?', body: 'There is no bill for this amount. Was it for the shop or personal?' },
    ],
  },
  'Annapurna Foods Distributors': {
    owner: 'Meena Sundaram',
    clerk: 'Bala Krishnan',
    groups: [
      { name: 'Grains and sugar', codes: ['FD-101', 'FD-103'] },
      { name: 'Pulses', codes: ['FD-102'] },
      { name: 'Oils', codes: ['FD-201'] },
      { name: 'Spices and tea', codes: ['FD-301', 'FD-302'] },
    ],
    category: 'Daily essentials',
    agents: [{ name: 'Karthik Raman', percent: '1' }, { name: 'Divya Subramanian', percent: '1.25' }],
    service: { name: 'Cold Storage and Handling', sac: '996721', rate: 450 },
    project: { name: 'Festival gift packs for Hotel Saravana Residency', second: 'New racks and cold room, Ambattur', value: 145_000, costs: 88_000, note: 'Packing and delivery of 500 gift packs to four hotels.' },
    people: [
      { name: 'Senthil Kumar', role: 'Warehouse supervisor', department: 'Warehouse', basic: 14_000, hra: 3_500, special: 2_500 },
      { name: 'Revathi Mohan', role: 'Accounts clerk', department: 'Office', basic: 11_500, hra: 2_875, special: 1_625 },
      { name: 'Arul Prakash', role: 'Driver', department: 'Delivery', basic: 12_000, hra: 2_500, special: 1_500 },
    ],
    leads: [
      { name: 'Monthly rice for a hospital kitchen', contact: 'Lakshmi Narayanan', city: 'Chennai', source: 'referral', value: 310_000, note: 'Wants a trial delivery of 40 bags first.' },
      { name: 'New supermarket in Tambaram', contact: 'Vignesh Babu', city: 'Chennai', source: 'phone', value: 480_000, note: 'Opening next month and asked for a full price list.' },
      { name: 'Tea and sugar for an office canteen', contact: 'Priya Anand', city: 'Sriperumbudur', source: 'website', value: 72_000, note: 'Needs delivery every Monday.' },
      { name: 'Wedding catering supply', contact: 'Ravi Shankar', city: 'Vellore', source: 'walk_in', value: 165_000, note: 'Date is fixed; waiting for the guest count.' },
      { name: 'Export of spices', contact: 'Joseph Mathew', city: 'Kochi', source: 'event', value: 600_000, note: 'Chose a supplier with an export house licence.' },
    ],
    loan: { name: 'Cold room loan', lender: 'Indian Bank Term Loans', principal: 600_000, rate: '10.25', months: 60 },
    assets: [
      { category: 'Plant and machinery', life: '15', tax: '15', name: 'Cold room, 20 tonnes', cost: 640_000, monthsAgo: 7, where: 'Ambattur Cold Store' },
      { category: 'Vehicles', life: '8', tax: '15', name: 'Delivery three-wheeler', cost: 285_000, monthsAgo: 6, where: 'Koyambedu' },
      { category: 'Computers', life: '3', tax: '40', name: 'Weighing scale with billing computer', cost: 62_000, monthsAgo: 5, where: 'Godown Street' },
    ],
    made: {
      product: { name: 'Kitchen Combo Pack', code: 'FD-501', hsn: '2106', unit: 'PAC', gst: 5, buy: 560, sell: 735 },
      quantity: 50,
      needs: [{ item: 'FD-102', each: 1 }, { item: 'FD-301', each: 1 }, { item: 'FD-302', each: 1 }, { item: { name: 'Printed Pouch', code: 'FD-591', hsn: '3923', unit: 'NOS', gst: 18, buy: 9, sell: 12 }, each: 1 }],
      labour: 750,
    },
    jobWorker: { name: 'Meenakshi Flour Mill', state: '33', pan: 'AAUFM0000F', city: 'Chennai', pincode: '600050', creditDays: 15 },
    jobWork: { product: { name: 'Rice Flour 25 kg', code: 'FD-502', hsn: '1102', unit: 'BAG', gst: 5, buy: 1_290, sell: 1_480 }, quantity: 20, needs: [{ code: 'FD-101', each: 1 }], rate: 45 },
    jobReceived: { material: { name: 'Customer Loose Pulses', code: 'FD-592', hsn: '0713', unit: 'KGS', gst: 5, buy: 95, sell: 95 }, product: { name: 'Pulses Packed for Customer', code: 'FD-503', hsn: '0713', unit: 'KGS', gst: 5, buy: 0, sell: 0 }, quantity: 500, rate: 4 },
    batch: { item: { name: 'Cow Ghee 1 L', code: 'FD-401', hsn: '0405', unit: 'NOS', gst: 5, buy: 540, sell: 635 }, lots: [{ code: 'GH-2608', quantity: 40, expiresIn: 25 }, { code: 'GH-2611', quantity: 90, expiresIn: 210 }] },
    packing: { item: { name: 'Carton, 12 Packets', code: 'PK-01', hsn: '4819', unit: 'NOS', gst: 18, buy: 18, sell: 24 }, forCode: 'FD-201', perQuantity: '12' },
    barcode: { code: 'FD-201', number: '2900000002012' },
    small: { name: 'Kumaran Paper Bags', state: '33', pan: 'ABLPK0000B', city: 'Chennai', pincode: '600058', creditDays: 45, udyam: 'UDYAM-TN-02-0000002' },
    abroad: { name: 'Singapura Grocers Pte Ltd', country: 'SG', city: 'Singapore', currency: 'SGD', rate: 65.4, older: 64.6, code: 'FD-302', quantity: 40, price: 7.2, port: 'INMAA1' },
    importer: { name: 'Mekong Cashew Company', country: 'VN', code: 'FD-301', quantity: 80, price: 1.15 },
    contractor: { name: 'Anbu Transport Services', state: '33', pan: 'AGYPA0000T', city: 'Chennai', pincode: '600095', creditDays: 15, work: 'Lorry hire for four deliveries to Vellore and Nellore', amount: 72_000 },
    notice: { tax: 'income_tax', subject: 'Cash deposits do not match the return of last year', section: '142(1)', demand: '0.00' },
    online: [{ code: 'FD-302', state: 'KERALA', pieces: 8 }, { code: 'FD-302', state: 'TAMIL NADU', pieces: 14 }, { code: 'FD-301', state: 'TAMIL NADU', pieces: 16 }, { code: 'FD-301', state: 'KARNATAKA', pieces: 10 }],
    onlineShop: 'Amazon India',
    shares: [{ name: 'Liquid Money Fund', kind: 'equity_fund', quantity: 900, buy: 104, now: 107 }, { name: 'Coromandel Food Parks Ltd', kind: 'listed', quantity: 200, buy: 186, now: 174 }],
    yard: { seller: { name: 'Palanisamy Farm', state: '33', pan: 'AHBPP0000F', city: 'Villupuram', pincode: '605602', creditDays: 7 }, item: { name: 'Onion, Farm Lot', code: 'FD-701', hsn: '0703', unit: 'QTL', gst: 0, buy: 0, sell: 0 }, bags: 80, kgPerBag: 50, pricePerQuintal: 2_350 },
    tradingAccounts: [{ name: 'Staples', codes: ['FD-101', 'FD-102', 'FD-103', 'FD-201'] }, { name: 'Spices and tea', codes: ['FD-301', 'FD-302'] }],
    requisition: { title: 'Sugar before Pongal', code: 'FD-103', quantity: 30 },
    questions: [
      { kind: 'document', title: 'Food licence renewal', body: 'Your licence ends soon. Please send a copy of the renewed one.' },
      { kind: 'query', title: 'Second payment to the oil supplier', body: 'Two payments of nearly the same amount went out in one week. Is one of them an advance?' },
    ],
  },
  'Sabarmati Furniture Works': {
    owner: 'Harshad Patel',
    clerk: 'Kinjal Dave',
    groups: [
      { name: 'Office furniture', codes: ['FN-101', 'FN-102', 'FN-103'] },
      { name: 'Home furniture', codes: ['FN-201', 'FN-202'] },
      { name: 'Steel furniture', codes: ['FN-301'] },
    ],
    category: 'Showroom range',
    agents: [{ name: 'Hardik Solanki', percent: '2' }, { name: 'Nisha Trivedi', percent: '2.5' }],
    service: { name: 'Fitting and Installation', sac: '998739', rate: 550 },
    project: { name: 'New office for Nirman Infotech, 60 seats', second: 'Library furniture, Vidya Mandir School', value: 340_000, costs: 172_000, note: 'Desks, chairs and storage with fitting on two floors.' },
    people: [
      { name: 'Jignesh Parmar', role: 'Workshop head', department: 'Workshop', basic: 22_000, hra: 6_000, special: 4_000 },
      { name: 'Kiran Vaghela', role: 'Carpenter', department: 'Workshop', basic: 16_000, hra: 4_000, special: 1_500 },
      { name: 'Mohsin Mansuri', role: 'Polisher', department: 'Workshop', basic: 14_500, hra: 3_500, special: 1_000 },
      { name: 'Bhavna Shah', role: 'Accountant', department: 'Office', basic: 19_000, hra: 5_000, special: 2_500 },
      { name: 'Ritesh Thakor', role: 'Showroom sales', department: 'Showroom', basic: 15_500, hra: 4_000, special: 2_000 },
    ],
    leads: [
      { name: 'Furniture for a co-working space', contact: 'Aakash Mehta', city: 'Ahmedabad', source: 'website', value: 1_250_000, note: 'Wants a drawing and a sample chair.' },
      { name: 'Sofas for a hotel lobby', contact: 'Farhan Vohra', city: 'Vadodara', source: 'referral', value: 380_000, note: 'Asked for darker cloth.' },
      { name: 'Benches for a college', contact: 'Smita Raval', city: 'Anand', source: 'phone', value: 540_000, note: 'Price must be sent before the 15th.' },
      { name: 'Dining sets for a restaurant', contact: 'Chirag Desai', city: 'Surat', source: 'social', value: 295_000, note: 'Visited the showroom with the interior designer.' },
      { name: 'Cupboards for a hostel', contact: 'Dhara Joshi', city: 'Rajkot', source: 'advert', value: 210_000, note: 'Budget was too low.' },
    ],
    loan: { name: 'Machinery loan', lender: 'State Bank of India SME Loans', principal: 900_000, rate: '10.50', months: 60 },
    assets: [
      { category: 'Plant and machinery', life: '15', tax: '15', name: 'Panel saw machine', cost: 680_000, monthsAgo: 7, where: 'Naroda workshop' },
      { category: 'Plant and machinery', life: '15', tax: '15', name: 'Edge banding machine', cost: 310_000, monthsAgo: 5, where: 'Naroda workshop' },
      { category: 'Computers', life: '3', tax: '40', name: 'Design computer', cost: 96_000, monthsAgo: 6, where: 'Office' },
    ],
    made: {
      product: { name: 'Study Table 3 ft', code: 'FN-501', hsn: '9403', unit: 'NOS', gst: 18, buy: 2_700, sell: 4_250 },
      quantity: 20,
      needs: [{ item: { name: 'Plywood Sheet 18 mm', code: 'RM-01', hsn: '4412', unit: 'NOS', gst: 18, buy: 1_650, sell: 1_900 }, each: 1 }, { item: { name: 'Laminate Sheet', code: 'RM-02', hsn: '3921', unit: 'NOS', gst: 18, buy: 720, sell: 860 }, each: 1 }, { item: { name: 'Steel Table Legs, Set of 4', code: 'RM-03', hsn: '9403', unit: 'SET', gst: 18, buy: 540, sell: 650 }, each: 1 }],
      labour: 6_000,
    },
    jobWorker: { name: 'Naroda Polishing Works', state: '24', pan: 'AAVFN0000P', city: 'Ahmedabad', pincode: '382330', creditDays: 15 },
    jobWork: { product: { name: 'Bookshelf, 5 Shelves, Teak Polish', code: 'FN-502', hsn: '9403', unit: 'NOS', gst: 18, buy: 4_500, sell: 6_400 }, quantity: 5, needs: [{ code: 'FN-103', each: 1 }], rate: 520 },
    jobReceived: { material: { name: 'Customer Teak Planks', code: 'RM-91', hsn: '4407', unit: 'NOS', gst: 18, buy: 900, sell: 900 }, product: { name: 'Door Frames Made for Customer', code: 'FN-503', hsn: '4418', unit: 'NOS', gst: 18, buy: 0, sell: 0 }, quantity: 16, rate: 1_150 },
    batch: { item: { name: 'Wood Polish 5 L', code: 'RM-11', hsn: '3209', unit: 'NOS', gst: 18, buy: 1_180, sell: 1_450 }, lots: [{ code: 'WP-0826', quantity: 10, expiresIn: 28 }, { code: 'WP-1126', quantity: 14, expiresIn: 330 }] },
    packing: { item: { name: 'Bubble Wrap Roll', code: 'PK-01', hsn: '3921', unit: 'ROL', gst: 18, buy: 420, sell: 500 }, forCode: 'FN-101', perQuantity: '8' },
    barcode: { code: 'FN-101', number: '2900000003019' },
    small: { name: 'Ambica Foam and Cloth', state: '24', pan: 'ABMPA0000F', city: 'Ahmedabad', pincode: '380001', creditDays: 45, udyam: 'UDYAM-GJ-01-0000003' },
    abroad: { name: 'Nordic Home Imports GmbH', country: 'DE', city: 'Hamburg', currency: 'EUR', rate: 97.5, older: 96.2, code: 'FN-201', quantity: 2, price: 265, port: 'INMUN1' },
    importer: { name: 'Milano Hardware Srl', country: 'IT', code: 'FN-101', quantity: 6, price: 32 },
    contractor: { name: 'Shakti Fabrication Labour', state: '24', pan: 'AHZPS0000L', city: 'Ahmedabad', pincode: '382350', creditDays: 15, work: 'Fitting labour for the Nirman Infotech office', amount: 98_000 },
    notice: { tax: 'tds', subject: 'Late deposit of TDS for the July quarter', section: '200A', demand: '6240.00' },
    online: [{ code: 'FN-101', state: 'RAJASTHAN', pieces: 2 }, { code: 'FN-101', state: 'GUJARAT', pieces: 3 }, { code: 'FN-103', state: 'MAHARASHTRA', pieces: 2 }],
    onlineShop: 'Amazon India',
    shares: [{ name: 'Corporate Bond Fund', kind: 'other', quantity: 1_500, buy: 98, now: 101 }, { name: 'Gujarat Timber Products Ltd', kind: 'listed', quantity: 150, buy: 410, now: 455 }],
    tradingAccounts: [{ name: 'Office range', codes: ['FN-101', 'FN-102', 'FN-103'] }, { name: 'Home range', codes: ['FN-201', 'FN-202', 'FN-301'] }],
    requisition: { title: 'Chairs for the Nirman Infotech order', code: 'FN-101', quantity: 30 },
    questions: [
      { kind: 'document', title: 'Bill of the panel saw machine', body: 'Please upload the supplier bill, so that we can claim the GST on it.' },
      { kind: 'query', title: 'Are the directors taking a salary this year?', body: 'If yes, tell us the monthly amount from April, so that we can deduct the tax.' },
    ],
  },
};
