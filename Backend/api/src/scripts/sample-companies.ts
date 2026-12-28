/**
 * The made-up businesses that `sample-data.ts` fills in. Every PAN has the digits 0000, which are never issued, and
 * every email address ends in example.com, so nothing here can belong to a real business.
 */
export interface SampleItem {
  name: string;
  code: string;
  hsn: string;
  unit: string;
  gst: number;
  buy: number;
  sell: number;
  /** Sold in an ordinary month. */
  monthly: number;
  supplier: number;
}

export interface SampleParty {
  name: string;
  state: string;
  pan?: string;
  city: string;
  pincode: string;
  creditDays: number;
}

export interface SampleCustomer extends SampleParty {
  /** `late` pays about seven weeks after the due date, `counter` at once. */
  pays: 'on time' | 'late' | 'counter';
}

export interface SampleCompany {
  name: string;
  legalName: string;
  entityType: 'proprietorship' | 'partnership' | 'private_limited';
  pan: string;
  state: string;
  address: string;
  city: string;
  pincode: string;
  phone: string;
  email: string;
  capital: number;
  bank: { name: string; ifsc: string; number: string };
  secondGodown: string;
  rent: number;
  salaries: number;
  electricity: number;
  invoicesPerMonth: number;
  items: SampleItem[];
  suppliers: SampleParty[];
  customers: SampleCustomer[];
}

export const SAMPLE_FIRM = 'Sample Accountants';

export const SAMPLE_COMPANIES: SampleCompany[] = [
  {
    name: 'Suryoday Electricals',
    legalName: 'Suryoday Electricals',
    entityType: 'proprietorship',
    pan: 'ABCPS0000K',
    state: '27',
    address: 'Shop 14, Laxmi Market, Budhwar Peth',
    city: 'Pune',
    pincode: '411002',
    phone: '0000000001',
    email: 'accounts@suryoday-electricals.example.com',
    capital: 1_500_000,
    bank: { name: 'HDFC Bank', ifsc: 'HDFC0000001', number: '50100000000001' },
    secondGodown: 'Hadapsar Warehouse',
    rent: 18_000,
    salaries: 45_000,
    electricity: 4_200,
    invoicesPerMonth: 8,
    items: [
      { name: 'LED Bulb 9W', code: 'EL-101', hsn: '8539', unit: 'NOS', gst: 18, buy: 62, sell: 85, monthly: 620, supplier: 0 },
      { name: 'LED Tube Light 20W', code: 'EL-102', hsn: '9405', unit: 'NOS', gst: 18, buy: 165, sell: 225, monthly: 210, supplier: 0 },
      { name: 'Copper Wire 1.5 sq mm (90 m)', code: 'EL-201', hsn: '8544', unit: 'ROL', gst: 18, buy: 1480, sell: 1790, monthly: 85, supplier: 1 },
      { name: 'Copper Wire 2.5 sq mm (90 m)', code: 'EL-202', hsn: '8544', unit: 'ROL', gst: 18, buy: 2350, sell: 2820, monthly: 48, supplier: 1 },
      { name: 'Modular Switch 6A', code: 'EL-301', hsn: '8536', unit: 'NOS', gst: 18, buy: 38, sell: 56, monthly: 900, supplier: 2 },
      { name: 'MCB Single Pole 16A', code: 'EL-302', hsn: '8536', unit: 'NOS', gst: 18, buy: 118, sell: 165, monthly: 190, supplier: 2 },
      { name: 'Ceiling Fan 1200 mm', code: 'EL-401', hsn: '8414', unit: 'NOS', gst: 18, buy: 1380, sell: 1750, monthly: 42, supplier: 0 },
    ],
    suppliers: [
      { name: 'Prakash Lighting Industries', state: '27', pan: 'AAFCP0000L', city: 'Mumbai', pincode: '400013', creditDays: 30 },
      { name: 'Vidyut Cables Pvt Ltd', state: '24', pan: 'AAGCV0000C', city: 'Vadodara', pincode: '390010', creditDays: 30 },
      { name: 'Metro Switchgear Agency', state: '27', pan: 'AAHFM0000S', city: 'Pune', pincode: '411037', creditDays: 21 },
    ],
    customers: [
      { name: 'Deshmukh Electric Works', state: '27', pan: 'AKLPD0000W', city: 'Pune', pincode: '411030', creditDays: 30, pays: 'on time' },
      { name: 'Greenfield Constructions', state: '27', pan: 'AAJCG0000F', city: 'Pune', pincode: '411014', creditDays: 45, pays: 'late' },
      { name: 'Kaveri Home Solutions', state: '29', pan: 'AAKFK0000H', city: 'Belagavi', pincode: '590001', creditDays: 30, pays: 'on time' },
      { name: 'Satara Hardware Mart', state: '27', pan: 'AMNPS0000M', city: 'Satara', pincode: '415001', creditDays: 15, pays: 'on time' },
      { name: 'Counter Sales', state: '27', city: 'Pune', pincode: '411002', creditDays: 0, pays: 'counter' },
    ],
  },
  {
    name: 'Annapurna Foods Distributors',
    legalName: 'Annapurna Foods Distributors',
    entityType: 'partnership',
    pan: 'AAZFA0000D',
    state: '33',
    address: '27 Godown Street, Koyambedu',
    city: 'Chennai',
    pincode: '600107',
    phone: '0000000002',
    email: 'accounts@annapurna-foods.example.com',
    capital: 2_600_000,
    bank: { name: 'Indian Bank', ifsc: 'IDIB000A001', number: '60000000000002' },
    secondGodown: 'Ambattur Cold Store',
    rent: 24_000,
    salaries: 52_000,
    electricity: 7_800,
    invoicesPerMonth: 9,
    items: [
      { name: 'Ponni Rice 25 kg', code: 'FD-101', hsn: '1006', unit: 'BAG', gst: 5, buy: 1220, sell: 1365, monthly: 260, supplier: 0 },
      { name: 'Toor Dal 1 kg', code: 'FD-102', hsn: '0713', unit: 'PAC', gst: 5, buy: 138, sell: 156, monthly: 950, supplier: 0 },
      { name: 'Sunflower Oil 1 L', code: 'FD-201', hsn: '1512', unit: 'PAC', gst: 5, buy: 128, sell: 143, monthly: 1400, supplier: 1 },
      { name: 'Sugar 50 kg', code: 'FD-103', hsn: '1701', unit: 'BAG', gst: 5, buy: 2080, sell: 2260, monthly: 70, supplier: 0 },
      { name: 'Turmeric Powder 500 g', code: 'FD-301', hsn: '0910', unit: 'PAC', gst: 5, buy: 92, sell: 118, monthly: 480, supplier: 2 },
      { name: 'Assam Tea 1 kg', code: 'FD-302', hsn: '0902', unit: 'PAC', gst: 5, buy: 285, sell: 345, monthly: 310, supplier: 2 },
    ],
    suppliers: [
      { name: 'Thanjavur Rice and Pulses Mill', state: '33', pan: 'AABFT0000R', city: 'Thanjavur', pincode: '613001', creditDays: 21 },
      { name: 'Godavari Edible Oils Ltd', state: '37', pan: 'AACCG0000E', city: 'Kakinada', pincode: '533001', creditDays: 15 },
      { name: 'Malabar Spice Traders', state: '32', pan: 'AADFM0000T', city: 'Kozhikode', pincode: '673001', creditDays: 30 },
    ],
    customers: [
      { name: 'Sri Murugan Super Market', state: '33', pan: 'AEFFS0000M', city: 'Chennai', pincode: '600017', creditDays: 15, pays: 'on time' },
      { name: 'Hotel Saravana Residency', state: '33', pan: 'AAFCH0000R', city: 'Chennai', pincode: '600034', creditDays: 30, pays: 'late' },
      { name: 'Nellore Provision Stores', state: '37', pan: 'AGHPN0000P', city: 'Nellore', pincode: '524001', creditDays: 21, pays: 'on time' },
      { name: 'Lakshmi Catering Services', state: '33', pan: 'AHJPL0000C', city: 'Vellore', pincode: '632001', creditDays: 15, pays: 'on time' },
      { name: 'Counter Sales', state: '33', city: 'Chennai', pincode: '600107', creditDays: 0, pays: 'counter' },
    ],
  },
  {
    name: 'Sabarmati Furniture Works',
    legalName: 'Sabarmati Furniture Works Private Limited',
    entityType: 'private_limited',
    pan: 'AAZCS0000F',
    state: '24',
    address: 'Plot 88, GIDC Estate, Naroda',
    city: 'Ahmedabad',
    pincode: '382330',
    phone: '0000000003',
    email: 'accounts@sabarmati-furniture.example.com',
    capital: 2_500_000,
    bank: { name: 'State Bank of India', ifsc: 'SBIN0000003', number: '30000000003' },
    secondGodown: 'SG Highway Showroom',
    rent: 62_000,
    salaries: 145_000,
    electricity: 18_500,
    invoicesPerMonth: 7,
    items: [
      { name: 'Office Chair, Mesh Back', code: 'FN-101', hsn: '9401', unit: 'NOS', gst: 18, buy: 3150, sell: 4390, monthly: 58, supplier: 0 },
      { name: 'Office Desk 4 ft', code: 'FN-102', hsn: '9403', unit: 'NOS', gst: 18, buy: 5400, sell: 7450, monthly: 34, supplier: 1 },
      { name: 'Bookshelf, 5 Shelves', code: 'FN-103', hsn: '9403', unit: 'NOS', gst: 18, buy: 3900, sell: 5500, monthly: 22, supplier: 1 },
      { name: 'Dining Table, 6 Seats', code: 'FN-201', hsn: '9403', unit: 'NOS', gst: 18, buy: 14_200, sell: 19_800, monthly: 9, supplier: 1 },
      { name: 'Sofa, 3 Seats', code: 'FN-202', hsn: '9401', unit: 'NOS', gst: 18, buy: 16_800, sell: 23_500, monthly: 11, supplier: 0 },
      { name: 'Steel Cupboard', code: 'FN-301', hsn: '9403', unit: 'NOS', gst: 18, buy: 8200, sell: 11_250, monthly: 16, supplier: 2 },
    ],
    suppliers: [
      { name: 'Comfort Seating Company', state: '24', pan: 'AAKFC0000S', city: 'Rajkot', pincode: '360002', creditDays: 30 },
      { name: 'Aravalli Timber and Boards', state: '08', pan: 'AALFA0000T', city: 'Udaipur', pincode: '313001', creditDays: 45 },
      { name: 'Bharat Steel Fabricators', state: '24', pan: 'AAMFB0000B', city: 'Ahmedabad', pincode: '382445', creditDays: 30 },
    ],
    customers: [
      { name: 'Nirman Infotech Pvt Ltd', state: '24', pan: 'AANCN0000N', city: 'Gandhinagar', pincode: '382010', creditDays: 30, pays: 'on time' },
      { name: 'Vidya Mandir School Trust', state: '24', pan: 'AAPTV0000V', city: 'Ahmedabad', pincode: '380015', creditDays: 45, pays: 'late' },
      { name: 'Aangan Interiors', state: '27', pan: 'AAQFA0000A', city: 'Mumbai', pincode: '400064', creditDays: 30, pays: 'on time' },
      { name: 'Patel Furniture Mall', state: '24', pan: 'ARSPP0000P', city: 'Surat', pincode: '395003', creditDays: 30, pays: 'on time' },
      { name: 'Counter Sales', state: '24', city: 'Ahmedabad', pincode: '382330', creditDays: 0, pays: 'counter' },
    ],
  },
];
