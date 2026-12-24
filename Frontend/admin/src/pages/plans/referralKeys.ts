import { BILLING_KEY } from '../../entities/billing/index.js';

/** Under the billing key, so that a new customer or a payment refreshes the referrals too. */
export const REFERRAL_KEY = [...BILLING_KEY, 'referrals'];
