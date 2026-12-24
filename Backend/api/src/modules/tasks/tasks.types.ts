import type { TaskFrequency, TaskPriority, TaskStatus } from '@books/shared';
import type { PoolClient } from 'pg';

import type { PermissionKey } from '../../db/seeds/permission-matrix.js';

/** T-2601 - everything a tasks service function receives. Runs in the caller's request transaction (never begins or commits). */
export interface TasksCtx {
  client: PoolClient;
  userId: string;
  firmId: string;
  permissions: ReadonlySet<PermissionKey>;
  /** Reaches every client; otherwise only the clients the person is assigned to (the T-1101 staff rule). */
  firmWide: boolean;
  ip?: string;
  requestId?: string;
}

/** What limits a read: the verified firm and, without firm-wide reach, the person's own clients. */
export interface TaskScope {
  firmId: string;
  userId: string;
  firmWide: boolean;
}

export interface Person {
  id: string;
  name: string;
}

export interface TaskRow {
  id: string;
  seq: number;
  company: { id: string; name: string } | null;
  title: string;
  notes: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueOn: string | null;
  overdue: boolean;
  dueSoon: boolean;
  assignee: Person | null;
  period: { frequency: TaskFrequency; start: string } | null;
  createdBy: Person;
  createdAt: string;
  completedAt: string | null;
  steps: { total: number; done: number };
  comments: number;
  version: number;
}

export interface RuleRow {
  id: string;
  title: string;
  notes: string | null;
  priority: TaskPriority;
  frequency: TaskFrequency;
  dueDay: number;
  dueMonthOffset: number;
  leadDays: number;
  appliesTo: 'all' | 'gst' | 'selected';
  companies: { id: string; name: string }[];
  clientCount: number;
  assignTo: 'none' | 'client_staff' | 'person';
  assignee: Person | null;
  active: boolean;
  coveredFrom: string;
  version: number;
  createdBy: string;
}
