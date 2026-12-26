import { emailToLoginId, type Paginated, type SignInItem, type SignInQuery } from '@books/shared';
import type { PoolClient } from 'pg';

import { listEveryone, type MemberScope } from './users.members.service.js';
import * as authService from '../auth/auth.service.js';
import { toPaginated } from '../tenancy/tenancy.service.js';

/** `GET …/sign-ins` (T-6507). Someone who left is listed too, up to the moment they left. */
export async function listSignIns(client: PoolClient, scope: MemberScope, actorUserId: string, query: SignInQuery): Promise<Paginated<SignInItem>> {
  const people = new Map((await listEveryone(client, scope, actorUserId)).filter((m) => !query.userId || m.userId === query.userId).map((m) => [m.userId, m]));
  const rows = await authService.listSignIns(
    [...people.values()].map((m) => ({ userId: m.userId, from: new Date(m.joinedAt), to: m.deactivatedAt ? new Date(m.deactivatedAt) : null })),
    { result: query.result ?? null, dateFrom: query.dateFrom ?? null, dateTo: query.dateTo ?? null, limit: query.pageSize, offset: (query.page - 1) * query.pageSize },
  );
  const iso = (at: Date | string | null) => (at === null ? null : new Date(at).toISOString());
  const data = rows.map(({ userId, total: _total, at, endedAt, ...row }) => {
    const person = people.get(userId)!;
    return { ...row, at: iso(at)!, endedAt: iso(endedAt), user: { id: userId, name: person.fullName, login: emailToLoginId(person.email) } };
  });
  return toPaginated(data, rows[0]?.total ?? 0, query.page, query.pageSize);
}
