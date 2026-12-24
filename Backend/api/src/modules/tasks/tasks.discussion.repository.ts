import type { PoolClient } from 'pg';

import type { Person } from './tasks.types.js';

/** T-5804 - SQL only. The caller has already loaded the task through the visibility rule; every statement repeats the firm on top of RLS. */

export interface StepRow {
  id: string;
  title: string;
  doneBy: Person | null;
  doneAt: string | null;
}
export interface CommentRow {
  id: string;
  body: string;
  author: Person;
  createdAt: string;
  editedAt: string | null;
}

export async function listSteps(client: PoolClient, firmId: string, taskId: string): Promise<StepRow[]> {
  const { rows } = await client.query<{ id: string; title: string; done_at: Date | null; done_by: string | null; done_name: string | null }>(
    `SELECT s.id, s.title, s.done_at, s.done_by, u.full_name AS done_name
       FROM firm_task_steps s LEFT JOIN users u ON u.id = s.done_by
      WHERE s.ca_firm_id = $1 AND s.task_id = $2 AND s.deleted_at IS NULL ORDER BY s.position, s.id`,
    [firmId, taskId],
  );
  return rows.map((r) => ({ id: r.id, title: r.title, doneBy: r.done_by !== null ? { id: r.done_by, name: r.done_name ?? '' } : null, doneAt: r.done_at?.toISOString() ?? null }));
}

/** Call with the task row locked, so two people adding at once get different places. */
export async function insertStep(client: PoolClient, firmId: string, taskId: string, title: string, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO firm_task_steps (ca_firm_id, task_id, title, created_by, position)
     VALUES ($1, $2, $3, $4, (SELECT COALESCE(MAX(position), 0) + 1 FROM firm_task_steps WHERE task_id = $2))`,
    [firmId, taskId, title, userId],
  );
}

/** Ticking a step that is already ticked keeps the first person and time. */
export async function updateStep(client: PoolClient, firmId: string, stepId: string, title: string, done: boolean, userId: string): Promise<void> {
  await client.query(
    `UPDATE firm_task_steps
        SET title = $3, done_at = CASE WHEN $4 THEN COALESCE(done_at, now()) END, done_by = CASE WHEN $4 THEN COALESCE(done_by, $5::uuid) END
      WHERE ca_firm_id = $1 AND id = $2`,
    [firmId, stepId, title, done, userId],
  );
}

export async function removeStep(client: PoolClient, firmId: string, stepId: string): Promise<void> {
  await client.query(`UPDATE firm_task_steps SET deleted_at = now() WHERE ca_firm_id = $1 AND id = $2`, [firmId, stepId]);
}

export async function listComments(client: PoolClient, firmId: string, taskId: string): Promise<CommentRow[]> {
  const { rows } = await client.query<{ id: string; body: string; author_id: string; author_name: string; created_at: Date; edited_at: Date | null }>(
    `SELECT k.id, k.body, k.author_id, u.full_name AS author_name, k.created_at, k.edited_at
       FROM firm_task_comments k JOIN users u ON u.id = k.author_id
      WHERE k.ca_firm_id = $1 AND k.task_id = $2 AND k.deleted_at IS NULL ORDER BY k.created_at, k.id`,
    [firmId, taskId],
  );
  return rows.map((r) => ({ id: r.id, body: r.body, author: { id: r.author_id, name: r.author_name }, createdAt: r.created_at.toISOString(), editedAt: r.edited_at?.toISOString() ?? null }));
}

export async function insertComment(client: PoolClient, firmId: string, taskId: string, body: string, userId: string): Promise<void> {
  await client.query(`INSERT INTO firm_task_comments (ca_firm_id, task_id, body, author_id) VALUES ($1, $2, $3, $4)`, [firmId, taskId, body, userId]);
}

export async function updateComment(client: PoolClient, firmId: string, commentId: string, body: string): Promise<void> {
  await client.query(`UPDATE firm_task_comments SET body = $3, edited_at = now() WHERE ca_firm_id = $1 AND id = $2`, [firmId, commentId, body]);
}

export async function removeComment(client: PoolClient, firmId: string, commentId: string, userId: string): Promise<void> {
  await client.query(`UPDATE firm_task_comments SET deleted_at = now(), deleted_by = $3 WHERE ca_firm_id = $1 AND id = $2`, [firmId, commentId, userId]);
}
