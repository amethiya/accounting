import { z } from 'zod';

import { TASK_FREQUENCIES } from './schedule.js';
import { paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-2601 / T-2602 / T-2603 (M19) - an accounting firm's own work: tasks with a due date, priority and assignee, repeating
 * work that creates those tasks, and one row per client. Firm scope only (`X-Scope: ca_firm:<id>`); clients never see any of it.
 */

export const TASK_STATUSES = ['pending', 'in_progress', 'done'] as const;
export const TASK_PRIORITIES = ['low', 'normal', 'high'] as const;
export const TASK_TITLE_MIN = 3;
export const TASK_TITLE_MAX = 150;
export const TASK_NOTES_MAX = 2000;
export const TASK_STEP_MAX = 200;
export const TASK_STEPS_MAX = 50;
export const TASK_COMMENT_MAX = 2000;
export const TASK_COMMENTS_MAX = 500;
/** "Due soon" everywhere means today up to this many days ahead. */
export const TASK_DUE_SOON_DAYS = 7;
export const TASK_RULE_LEAD_DAYS_DEFAULT = 15;
export const TASK_RULE_LEAD_DAYS_MAX = 60;
export const TASK_RULE_CLIENTS_MAX = 1000;
export const TASK_RULES_MAX = 100;

export const taskStatus = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatus>;
export const taskPriority = z.enum(TASK_PRIORITIES);
export type TaskPriority = z.infer<typeof taskPriority>;
export const taskFrequency = z.enum(TASK_FREQUENCIES);

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, VALIDATION_CODES.DATE_INVALID);
const title = z.string().trim().min(TASK_TITLE_MIN).max(TASK_TITLE_MAX);
const notes = z.string().trim().max(TASK_NOTES_MAX);

export const taskIdParams = z.object({ id: z.string().uuid() });

// --------------------------------------------------------------------- tasks

export const createTaskBody = z
  .object({
    title,
    notes: notes.optional(),
    priority: taskPriority.default('normal'),
    dueOn: isoDate.nullable().optional(),
    /** Omit for the firm's own work. */
    companyId: z.string().uuid().nullable().optional(),
    assigneeId: z.string().uuid().nullable().optional(),
  })
  .strict();
export type CreateTaskBody = z.input<typeof createTaskBody>;

export const updateTaskBody = z
  .object({
    title: title.optional(),
    notes: notes.nullable().optional(),
    priority: taskPriority.optional(),
    dueOn: isoDate.nullable().optional(),
    assigneeId: z.string().uuid().nullable().optional(),
    status: taskStatus.optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 1, { message: VALIDATION_CODES.EMPTY_PATCH });
export type UpdateTaskBody = z.infer<typeof updateTaskBody>;

export const taskPersonRef = z.object({ id: z.string().uuid(), name: z.string() });
export type TaskPersonRef = z.infer<typeof taskPersonRef>;

export const taskView = z.object({
  id: z.string().uuid(),
  ref: z.string(),
  title: z.string(),
  notes: z.string().nullable(),
  status: taskStatus,
  priority: taskPriority,
  dueOn: z.string().nullable(),
  overdue: z.boolean(),
  dueSoon: z.boolean(),
  /** Null for the firm's own work. */
  company: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  assignee: taskPersonRef.nullable(),
  /** Set when repeating work created the task. */
  period: z.object({ frequency: taskFrequency, start: z.string() }).nullable(),
  createdBy: taskPersonRef,
  createdAt: z.string(),
  completedAt: z.string().nullable(),
  steps: z.object({ total: z.number().int(), done: z.number().int() }),
  comments: z.number().int(),
  version: z.number().int(),
  can: z.object({
    /** Title, notes, priority and due date. */
    edit: z.boolean(),
    changeStatus: z.boolean(),
    /** Give the task to anyone. */
    assign: z.boolean(),
    /** Take an unassigned task, or hand back one's own. */
    claim: z.boolean(),
    delete: z.boolean(),
  }),
});
export type TaskView = z.infer<typeof taskView>;

// ------------------------------------------------- steps and comments (T-5804)

export const taskStepParams = z.object({ id: z.string().uuid(), stepId: z.string().uuid() });
export const taskCommentParams = z.object({ id: z.string().uuid(), commentId: z.string().uuid() });

const stepTitle = z.string().trim().min(1).max(TASK_STEP_MAX);
export const createTaskStepBody = z.object({ title: stepTitle }).strict();
export type CreateTaskStepBody = z.infer<typeof createTaskStepBody>;
export const updateTaskStepBody = z
  .object({ title: stepTitle.optional(), done: z.boolean().optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: VALIDATION_CODES.EMPTY_PATCH });
export type UpdateTaskStepBody = z.infer<typeof updateTaskStepBody>;
export const taskCommentBody = z.object({ body: z.string().trim().min(1).max(TASK_COMMENT_MAX) }).strict();
export type TaskCommentBody = z.infer<typeof taskCommentBody>;

export const taskStepView = z.object({
  id: z.string().uuid(),
  title: z.string(),
  done: z.boolean(),
  doneBy: taskPersonRef.nullable(),
  doneAt: z.string().nullable(),
});
export type TaskStepView = z.infer<typeof taskStepView>;
export const taskCommentView = z.object({
  id: z.string().uuid(),
  body: z.string(),
  author: taskPersonRef,
  createdAt: z.string(),
  editedAt: z.string().nullable(),
  can: z.object({ edit: z.boolean(), delete: z.boolean() }),
});
export type TaskCommentView = z.infer<typeof taskCommentView>;

/** Everything under one task. Every write answers with it, so the screen never has to guess. */
export const taskDiscussionView = z.object({
  steps: z.array(taskStepView),
  /** Oldest first. */
  comments: z.array(taskCommentView),
  can: z.object({
    /** Add, tick, rename and remove steps: whoever may change the task's status. */
    steps: z.boolean(),
    /** Anyone who works on tasks and can see this one. */
    comment: z.boolean(),
  }),
});
export type TaskDiscussionView = z.infer<typeof taskDiscussionView>;

export const TASK_SORTS = ['dueOn:asc', 'completedAt:desc'] as const;

export const taskListQuery = z.object({
  /** One status, or omitted for everything not done. */
  status: taskStatus.optional(),
  companyId: z.string().uuid().optional(),
  /** `me`, `none` or a user id. */
  assignee: z.union([z.enum(['me', 'none']), z.string().uuid()]).optional(),
  due: z.enum(['overdue', 'soon']).optional(),
  priority: taskPriority.optional(),
  search: z.string().trim().min(2).max(100).optional(),
  sort: z.enum(TASK_SORTS).default('dueOn:asc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type TaskListQuery = z.infer<typeof taskListQuery>;
export const taskListResponse = paginated(taskView);
export type TaskListResponse = z.infer<typeof taskListResponse>;

export const taskSummaryView = z.object({
  mine: z.number().int(),
  overdue: z.number().int(),
  dueSoon: z.number().int(),
  unassigned: z.number().int(),
  /** What this person may do, so the screens show only what the server will accept. */
  can: z.object({ create: z.boolean(), assign: z.boolean(), manageRepeating: z.boolean() }),
});
export type TaskSummaryView = z.infer<typeof taskSummaryView>;

export const taskPeopleQuery = z.object({ companyId: z.string().uuid().optional() });
export type TaskPeopleQuery = z.infer<typeof taskPeopleQuery>;
export const taskPeopleResponse = z.object({ people: z.array(taskPersonRef.extend({ openTasks: z.number().int() })) });
export type TaskPeopleResponse = z.infer<typeof taskPeopleResponse>;

// -------------------------------------------------------------- every client

export const TASK_CLIENT_FILTERS = ['all', 'overdue', 'soon', 'unassigned', 'none'] as const;

export const taskClientsQuery = z.object({
  /** `none` = clients with no open task at all, the ones that may have been forgotten. */
  show: z.enum(TASK_CLIENT_FILTERS).default('all'),
  search: z.string().trim().min(2).max(100).optional(),
  sort: z.enum(['urgency', 'name']).default('urgency'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type TaskClientsQuery = z.infer<typeof taskClientsQuery>;

export const taskClientRow = z.object({
  company: z.object({ id: z.string().uuid(), name: z.string(), gstin: z.string().nullable() }),
  staff: z.array(taskPersonRef),
  open: z.number().int(),
  overdue: z.number().int(),
  dueSoon: z.number().int(),
  unassigned: z.number().int(),
  doneThisMonth: z.number().int(),
  next: z.object({ id: z.string().uuid(), title: z.string(), dueOn: z.string(), overdue: z.boolean(), assignee: taskPersonRef.nullable() }).nullable(),
  /** Documents waiting for the firm's approval; null when the caller may not see them. */
  toReview: z.number().int().nullable(),
  /** Open client requests; null when unknown. */
  openRequests: z.number().int().nullable(),
});
export type TaskClientRow = z.infer<typeof taskClientRow>;

export const taskClientsResponse = paginated(taskClientRow).extend({
  /** Counts over every client the caller can reach, whatever the filter. */
  totals: z.object({
    clients: z.number().int(),
    overdue: z.number().int(),
    soon: z.number().int(),
    unassigned: z.number().int(),
    none: z.number().int(),
  }),
});
export type TaskClientsResponse = z.infer<typeof taskClientsResponse>;

// ------------------------------------------------------------ repeating work

export const TASK_RULE_APPLIES = ['all', 'gst', 'selected'] as const;
export const TASK_RULE_ASSIGN = ['none', 'client_staff', 'person'] as const;

const ruleFields = {
  title,
  notes: notes.nullable().optional(),
  priority: taskPriority,
  frequency: taskFrequency,
  dueDay: z.number().int().min(1).max(31),
  /** Months after the period ends. 0 = due inside the period's last month. */
  dueMonthOffset: z.number().int().min(0).max(12),
  /** The task appears this many days before it is due. */
  leadDays: z.number().int().min(1).max(TASK_RULE_LEAD_DAYS_MAX),
  /** `gst` = clients with a GSTIN on file, now or later. */
  appliesTo: z.enum(TASK_RULE_APPLIES),
  companyIds: z.array(z.string().uuid()).max(TASK_RULE_CLIENTS_MAX).default([]),
  /** `client_staff` = the one person assigned to the client; left unassigned when there are none or several. */
  assignTo: z.enum(TASK_RULE_ASSIGN),
  assigneeId: z.string().uuid().nullable().optional(),
  active: z.boolean().default(true),
};

function checkRule(v: { appliesTo: string; companyIds: string[]; assignTo: string; assigneeId?: string | null | undefined }, ctx: z.RefinementCtx): void {
  if (v.appliesTo === 'selected' && v.companyIds.length === 0) ctx.addIssue({ code: 'custom', path: ['companyIds'], message: VALIDATION_CODES.REQUIRED });
  if (v.appliesTo !== 'selected' && v.companyIds.length > 0) ctx.addIssue({ code: 'custom', path: ['companyIds'], message: VALIDATION_CODES.NOT_ALLOWED });
  if (v.assignTo === 'person' && !v.assigneeId) ctx.addIssue({ code: 'custom', path: ['assigneeId'], message: VALIDATION_CODES.REQUIRED });
  if (v.assignTo !== 'person' && v.assigneeId) ctx.addIssue({ code: 'custom', path: ['assigneeId'], message: VALIDATION_CODES.NOT_ALLOWED });
}

export const createTaskRuleBody = z.object(ruleFields).strict().superRefine(checkRule);
export type CreateTaskRuleBody = z.input<typeof createTaskRuleBody>;
/** Replaces the whole rule. Tasks it already created stay as they are. */
export const updateTaskRuleBody = z.object({ ...ruleFields, expectedVersion: z.number().int().min(1) }).strict().superRefine(checkRule);
export type UpdateTaskRuleBody = z.input<typeof updateTaskRuleBody>;

export const taskRuleView = z.object({
  id: z.string().uuid(),
  title: z.string(),
  notes: z.string().nullable(),
  priority: taskPriority,
  frequency: taskFrequency,
  dueDay: z.number().int(),
  dueMonthOffset: z.number().int(),
  leadDays: z.number().int(),
  appliesTo: z.enum(TASK_RULE_APPLIES),
  /** The chosen clients, when it applies to `selected`. */
  companies: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
  /** Clients it covers today. */
  clientCount: z.number().int(),
  assignTo: z.enum(TASK_RULE_ASSIGN),
  assignee: taskPersonRef.nullable(),
  active: z.boolean(),
  next: z.object({ periodStart: z.string(), dueOn: z.string() }),
  version: z.number().int(),
});
export type TaskRuleView = z.infer<typeof taskRuleView>;

export const taskRuleSuggestion = z.object({
  key: z.enum(['gstr1_monthly', 'gstr1_quarterly', 'gstr3b_monthly', 'gstr3b_quarterly']),
  title: z.string(),
  frequency: taskFrequency,
  dueDay: z.number().int(),
  dueMonthOffset: z.number().int(),
});
export type TaskRuleSuggestion = z.infer<typeof taskRuleSuggestion>;

export const taskRuleListResponse = z.object({
  rules: z.array(taskRuleView),
  /** Starting points whose due day comes from the platform's GST rules, never from code. */
  suggestions: z.array(taskRuleSuggestion),
});
export type TaskRuleListResponse = z.infer<typeof taskRuleListResponse>;

export const taskRuleSavedResponse = z.object({ rule: taskRuleView, /** Tasks created straight away. */ created: z.number().int() });
export type TaskRuleSavedResponse = z.infer<typeof taskRuleSavedResponse>;

