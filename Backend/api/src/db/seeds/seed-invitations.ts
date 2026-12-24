import type { Pool } from 'pg';

import { env } from '../../config/env.js';
import { generateInvitationToken, hashToken } from '../../lib/tokens.js';

/**
 * T-0703 dev seed: one pending invitation to Demo Company A (a brand-new person,
 * Sales User) and one to Demo CA Firm (an existing demo user, CA Staff). Prints
 * both accept links to stdout so the flow can be tried without the mail worker.
 * Dev only: the seed never runs in production. Idempotent: an already-pending
 * invitation gets a fresh token (and so a fresh printed link).
 */
const DOMAIN = 'demo.booksERP.test';

interface Plan {
  kind: 'company' | 'ca_firm';
  scopeName: string;
  email: string;
  fullName: string;
  phone: string;
  roleSlug: string;
  inviterEmail: string;
}

const PLANS: Plan[] = [
  { kind: 'company', scopeName: 'Demo Company A', email: `invitee-new@${DOMAIN}`, fullName: 'Invited Newcomer', phone: '9000000001', roleSlug: 'sales-user', inviterEmail: `demo-business-owner@${DOMAIN}` },
  { kind: 'ca_firm', scopeName: 'Demo CA Firm', email: `demo-auditor@${DOMAIN}`, fullName: 'Auditor (Demo)', phone: '9000000002', roleSlug: 'ca-staff', inviterEmail: `demo-ca-owner@${DOMAIN}` },
];

export async function seedInvitations(pool: Pool): Promise<string[]> {
  const links: string[] = [];
  for (const plan of PLANS) {
    const table = plan.kind === 'company' ? 'companies' : 'ca_firms';
    const scope = (await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1 ORDER BY created_at LIMIT 1`, [plan.scopeName])).rows[0];
    const role = (await pool.query<{ id: string }>('SELECT id FROM roles WHERE slug = $1 AND partner_id IS NULL', [plan.roleSlug])).rows[0];
    const inviter = (await pool.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = lower($1)', [plan.inviterEmail])).rows[0];
    if (!scope || !role || !inviter) throw new Error(`seedInvitations: missing scope, role or inviter for ${plan.email}`);

    await pool.query(
      `INSERT INTO users (email, full_name, phone, status) VALUES ($1, $2, $3, 'invited') ON CONFLICT DO NOTHING`,
      [plan.email, plan.fullName, plan.phone],
    );
    const user = (await pool.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = lower($1)', [plan.email])).rows[0]!;

    const column = plan.kind === 'company' ? 'company_id' : 'ca_firm_id';
    const token = generateInvitationToken();
    const updated = await pool.query(
      `UPDATE user_invitations SET token_hash = $3, expires_at = now() + ($4::int * interval '1 hour'), updated_at = now()
        WHERE ${column} = $1 AND lower(email) = lower($2) AND status = 'pending'`,
      [scope.id, plan.email, hashToken(token), env.INVITE_TTL_HOURS],
    );
    if (updated.rowCount === 0) {
      await pool.query(
        `INSERT INTO user_invitations (scope_type, ${column}, email, full_name, phone, role_ids, token_hash, expires_at, invited_user_id, invited_by)
         VALUES ($1, $2, $3, $4, $5, ARRAY[$6]::uuid[], $7, now() + ($8::int * interval '1 hour'), $9, $10)`,
        [plan.kind, scope.id, plan.email, plan.fullName, plan.phone, role.id, hashToken(token), env.INVITE_TTL_HOURS, user.id, inviter.id],
      );
    }
    links.push(`${plan.email} -> ${plan.scopeName}: ${env.WEB_APP_URL.replace(/\/+$/, '')}/accept-invite#token=${token}`);
  }
  return links;
}
