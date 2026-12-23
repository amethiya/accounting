import type { TaskClientRow, TaskDiscussionView, TaskRuleView, TaskSummaryView, TaskView } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { EveryClientPage, RepeatingWorkPage, TasksLayout, TasksPage } from './index.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

/** T-2611 / T-2612 / T-2613 - the three Tasks tabs against a stubbed API: what shows, what is sent, and what stays hidden. */

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const FIRM = uuid(1);
const ME = { id: uuid(2), name: 'Asha Rao' };
const COLLEAGUE = { id: uuid(3), name: 'Ravi Shah' };
const CLIENT = { id: uuid(4), name: 'Mehta Traders' };

const task = (over: Partial<TaskView> = {}): TaskView => ({
  id: uuid(10),
  ref: 'T-1',
  title: 'Collect bank papers',
  notes: null,
  status: 'pending',
  priority: 'normal',
  dueOn: '2026-01-05',
  overdue: true,
  dueSoon: false,
  company: CLIENT,
  assignee: null,
  period: null,
  createdBy: COLLEAGUE,
  createdAt: '2026-01-01T10:00:00.000Z',
  completedAt: null,
  steps: { total: 0, done: 0 },
  comments: 0,
  version: 4,
  can: { edit: true, changeStatus: true, assign: true, claim: true, delete: true },
  ...over,
});
const clientRow: TaskClientRow = {
  company: { ...CLIENT, gstin: null },
  staff: [COLLEAGUE],
  open: 2,
  overdue: 1,
  dueSoon: 0,
  unassigned: 1,
  doneThisMonth: 0,
  next: { id: uuid(10), title: 'Collect bank papers', dueOn: '2026-01-05', overdue: true, assignee: null },
  toReview: null,
  openRequests: 3,
};
const ruleView: TaskRuleView = {
  id: uuid(20),
  title: 'Monthly books',
  notes: null,
  priority: 'normal',
  frequency: 'monthly',
  dueDay: 10,
  dueMonthOffset: 1,
  leadDays: 15,
  appliesTo: 'selected',
  companies: [CLIENT],
  clientCount: 1,
  assignTo: 'none',
  assignee: null,
  active: true,
  next: { periodStart: '2026-01-01', dueOn: '2026-02-10' },
  version: 7,
};

interface Sent {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown> | null;
  scope: string | null;
}
let sent: Sent[];
let tasks: TaskView[];
let discussion: TaskDiscussionView;
let can: TaskSummaryView['can'];
let refuse: { method: string; status: number; reason: string } | null;

const paged = (data: unknown[]) => ({ data, page: 1, pageSize: 50, total: data.length, totalPages: 1 });

function respond(method: string, path: string, query: URLSearchParams): unknown {
  if (path.endsWith('/tasks/summary')) return { mine: 5, overdue: 1, dueSoon: 2, unassigned: 3, can };
  if (path.endsWith('/tasks/people')) return { people: [{ ...ME, openTasks: 1 }, { ...COLLEAGUE, openTasks: 0 }] };
  if (path.endsWith('/tasks/clients')) return { ...paged([clientRow]), totals: { clients: 9, overdue: 1, soon: 0, unassigned: 1, none: 6 } };
  if (path.endsWith('/tasks/rules')) {
    if (method === 'POST') return { rule: ruleView, created: 2 };
    return { rules: [ruleView], suggestions: [{ key: 'gstr1_monthly', title: 'GSTR-1', frequency: 'monthly', dueDay: 11, dueMonthOffset: 1 }] };
  }
  if (path.includes('/tasks/rules/')) return { rule: { ...ruleView, active: false }, created: 0 };
  if (path.endsWith('/tasks')) {
    if (method === 'POST') return task();
    const status = query.get('status');
    return paged(tasks.filter((x) => (status ? x.status === status : x.status !== 'done')));
  }
  if (/\/(discussion|steps|comments)(\/|$)/.test(path)) return discussion;
  if (path.includes('/tasks/')) return tasks.find((x) => path.endsWith(x.id));
  return paged([]);
}

function renderAt(url: string) {
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter initialEntries={[url]}>
          <Suspense fallback={<div>Loading</div>}>
            <Routes>
              <Route path="/practice/tasks" element={<TasksLayout />}>
                <Route index element={<TasksPage />} />
                <Route path="clients" element={<EveryClientPage />} />
                <Route path="repeating" element={<RepeatingWorkPage />} />
              </Route>
            </Routes>
          </Suspense>
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
  return userEvent.setup();
}
const lastWrite = () => sent.filter((s) => s.method !== 'GET').at(-1);

beforeAll(async () => {
  await initI18n({ brand: TEST_BRAND });
  await i18n.changeLanguage('en');
  await i18n.loadNamespaces(['tasks']);
});

beforeEach(() => {
  resetSessionForTest();
  useSessionStore.setState({
    status: 'authenticated',
    accessToken: 'access-token',
    user: { id: ME.id, email: 'asha@example.test', fullName: ME.name, mfaEnabled: false },
    permissions: ['tasks.view'],
    actingContext: { kind: 'scope', scopeType: 'ca_firm', scopeId: FIRM },
  });
  sent = [];
  discussion = { steps: [], comments: [], can: { steps: true, comment: true } };
  tasks = [task(), task({ id: uuid(11), title: 'File papers', status: 'done', overdue: false, assignee: COLLEAGUE })];
  can = { create: true, assign: true, manageRepeating: true };
  refuse = null;
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL, init: RequestInit = {}) => {
      const url = new URL(String(input), 'http://api.test');
      const method = init.method ?? 'GET';
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      sent.push({ method, path: url.pathname, query: url.searchParams, body, scope: new Headers(init.headers).get('X-Scope') });
      if (refuse && refuse.method === method) {
        return Promise.resolve(Response.json({ error: { code: 'CONFLICT', message: 'x', reason: refuse.reason } }, { status: refuse.status }));
      }
      if (method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(Response.json(respond(method, url.pathname, url.searchParams)));
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe('Tasks tab', () => {
  it('shows each task in its status column and asks only for this firm', async () => {
    renderAt('/practice/tasks');
    const todo = await screen.findByRole('region', { name: 'To do' });
    expect(await within(todo).findByText('Collect bank papers')).toBeInTheDocument();
    expect(within(todo).getByText('Overdue')).toBeInTheDocument();
    expect(await within(screen.getByRole('region', { name: 'Done' })).findByText('File papers')).toBeInTheDocument();
    expect(new Set(sent.map((s) => s.scope))).toEqual(new Set([`ca_firm:${FIRM}`]));
  });

  it('takes an unassigned task for the signed-in person, with the version on screen', async () => {
    const user = renderAt('/practice/tasks');
    await user.click(await screen.findByRole('button', { name: 'Take Collect bank papers' }));
    await waitFor(() => expect(lastWrite()?.body).toEqual({ assigneeId: ME.id, expectedVersion: 4 }));
  });

  it('offers no step the server would refuse', async () => {
    tasks = [task({ assignee: COLLEAGUE, can: { edit: false, changeStatus: false, assign: false, claim: false, delete: false } })];
    can = { create: false, assign: false, manageRepeating: false };
    renderAt('/practice/tasks');
    await screen.findByText('Collect bank papers');
    expect(screen.queryByRole('button', { name: /^(Take|Start) / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Repeating work' })).not.toBeInTheDocument();
  });

  it('ignores values in the address that the server would reject', async () => {
    renderAt('/practice/tasks?client=abc&due=never&priority=urgent&assignee=x');
    await screen.findByText('Collect bank papers');
    const list = sent.find((s) => s.path.endsWith('/tasks'));
    expect([...(list?.query.keys() ?? [])].sort()).toEqual(['page', 'pageSize', 'sort', 'status']);
  });

  it('will not add a task without a name, then sends what was typed', async () => {
    const user = renderAt('/practice/tasks?new=1');
    const form = await screen.findByRole('dialog', { name: 'Add a task' });
    const add = within(form).getByRole('button', { name: 'Add task' });
    await user.click(add);
    expect(within(form).getByText('Enter 3 to 150 characters.')).toBeInTheDocument();
    expect(lastWrite()).toBeUndefined();

    await user.type(within(form).getByRole('textbox', { name: /What has to be done/ }), 'Reconcile the bank');
    await user.click(add);
    await waitFor(() => expect(lastWrite()?.body).toMatchObject({ title: 'Reconcile the bank', companyId: null, assigneeId: null, dueOn: null, priority: 'normal' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sends only what changed when a task is edited', async () => {
    const user = renderAt('/practice/tasks');
    await user.click(await screen.findByRole('button', { name: 'Collect bank papers' }));
    const form = await screen.findByRole('dialog', { name: 'Task' });
    const title = await within(form).findByRole('textbox', { name: /What has to be done/ });
    await user.clear(title);
    await user.type(title, 'Collect all papers');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    // The due date is already past; leaving it alone must not block the save.
    await waitFor(() => expect(lastWrite()?.body).toEqual({ title: 'Collect all papers', expectedVersion: 4 }));
  });

  it('says so in words when a save is refused, and keeps the form open', async () => {
    refuse = { method: 'PUT', status: 403, reason: 'TASK_NOT_ALLOWED' };
    const user = renderAt('/practice/tasks');
    await user.click(await screen.findByRole('button', { name: 'Collect bank papers' }));
    const form = await screen.findByRole('dialog', { name: 'Task' });
    await user.type(await within(form).findByRole('textbox', { name: /Notes/ }), 'Call first');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    expect(await within(form).findByText(/Only the person this task is assigned to/)).toBeInTheDocument();
  });
});

describe('steps and comments of a task', () => {
  const step = { id: uuid(40), title: 'Match purchases', done: false, doneBy: null, doneAt: null };
  const comment = { id: uuid(41), body: 'Bank papers are late', author: COLLEAGUE, createdAt: '2026-01-02T10:00:00.000Z', editedAt: null, can: { edit: false, delete: false } };
  const open = async () => {
    const user = renderAt(`/practice/tasks?task=${uuid(10)}`);
    await screen.findByDisplayValue('Collect bank papers');
    return { user, drawer: screen.getByRole('dialog', { name: 'Task' }) };
  };

  it('shows how far the steps are on the card', async () => {
    tasks = [task({ steps: { total: 3, done: 1 }, comments: 2 })];
    renderAt('/practice/tasks');
    expect(await screen.findByTitle('1 of 3 done')).toHaveTextContent('1/3');
    expect(screen.getByTitle('Comments')).toHaveTextContent('2');
  });

  it('adds and ticks a step at once, without saving the form', async () => {
    discussion = { steps: [step], comments: [], can: { steps: true, comment: true } };
    const { user, drawer } = await open();
    await user.type(await within(drawer).findByRole('textbox', { name: 'New step' }), 'Check the tax{Enter}');
    await waitFor(() => expect(lastWrite()).toMatchObject({ method: 'POST', body: { title: 'Check the tax' } }));
    await waitFor(() => expect(within(drawer).getByRole('textbox', { name: 'New step' })).toHaveValue(''));
    await user.click(within(drawer).getByRole('checkbox', { name: 'Match purchases' }));
    await waitFor(() => expect(lastWrite()).toMatchObject({ method: 'PUT', body: { done: true } }));
    expect(lastWrite()?.path).toMatch(new RegExp(`/tasks/${uuid(10)}/steps/${step.id}$`));
  });

  it('someone who only follows the task can comment but not tick', async () => {
    discussion = { steps: [step], comments: [comment], can: { steps: false, comment: true } };
    const { user, drawer } = await open();
    expect(await within(drawer).findByRole('checkbox', { name: 'Match purchases' })).toBeDisabled();
    expect(within(drawer).queryByRole('textbox', { name: 'New step' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    const add = within(drawer).getByRole('button', { name: 'Add comment' });
    expect(add).toBeDisabled();
    await user.type(within(drawer).getByRole('textbox', { name: 'New comment' }), 'I will call them');
    await user.click(add);
    await waitFor(() => expect(lastWrite()).toMatchObject({ method: 'POST', body: { body: 'I will call them' } }));
  });

  it('keeps the words and says why when a comment is refused', async () => {
    discussion = { steps: [], comments: [{ ...comment, can: { edit: true, delete: true } }], can: { steps: true, comment: true } };
    refuse = { method: 'PUT', status: 404, reason: 'TASK_COMMENT_NOT_FOUND' };
    const { user, drawer } = await open();
    await user.click(await within(drawer).findByRole('button', { name: 'Edit' }));
    const box = within(drawer).getByRole('textbox', { name: 'Edit your comment' });
    await user.type(box, ' again');
    await user.click(within(drawer).getByRole('button', { name: 'Save comment' }));
    expect(await within(drawer).findByText(/This comment was removed/)).toBeInTheDocument();
    expect(box).toHaveValue('Bank papers are late again');
  });
});

describe('a link to one task', () => {
  it('opens it even when it is not in the list', async () => {
    renderAt(`/practice/tasks?q=nothing&task=${uuid(10)}`);
    expect(await screen.findByDisplayValue('Collect bank papers')).toBeInTheDocument();
  });
});

describe('Every client tab', () => {
  it('shows a client\'s next deadline, and a dash for what this person may not see', async () => {
    renderAt('/practice/tasks/clients');
    const row = (await screen.findByText('Mehta Traders')).closest('tr') as HTMLElement;
    expect(within(row).getByText('05-01-2026')).toBeInTheDocument();
    expect(within(row).getByText('Collect bank papers')).toBeInTheDocument();
    expect(within(row).getByText('Ravi Shah')).toBeInTheDocument();
    expect(within(row).getByText('—')).toBeInTheDocument();
  });

  it('a card at the top narrows the list, and a row opens that client\'s tasks', async () => {
    const user = renderAt('/practice/tasks/clients');
    await screen.findByText('Mehta Traders');
    await user.click(screen.getByRole('button', { name: /Clients with nothing planned/ }));
    await waitFor(() => expect(sent.at(-1)?.query.get('show')).toBe('none'));

    await user.click(await screen.findByText('Mehta Traders'));
    await screen.findByRole('region', { name: 'To do' });
    await waitFor(() => expect(sent.some((s) => s.path.endsWith('/tasks') && s.query.get('companyId') === CLIENT.id)).toBe(true));
  });
});

describe('Repeating work tab', () => {
  it('sends anyone who may not manage it back to Tasks, without asking for the rules', async () => {
    can = { create: true, assign: true, manageRepeating: false };
    renderAt('/practice/tasks/repeating');
    expect(await screen.findByRole('region', { name: 'To do' })).toBeInTheDocument();
    expect(sent.some((s) => s.path.endsWith('/rules'))).toBe(false);
  });

  it('a suggestion fills the form with the due day the server gave', async () => {
    const user = renderAt('/practice/tasks/repeating');
    await user.click(await screen.findByRole('button', { name: /GSTR-1, Every month, by day 11/ }));
    const form = await screen.findByRole('dialog', { name: 'Add repeating work' });
    expect(within(form).getByText(/^Next one: .* due 11-\d{2}-\d{4}\.$/)).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Add repeating work' }));
    await waitFor(() =>
      expect(lastWrite()?.body).toMatchObject({ title: 'GSTR-1', frequency: 'monthly', dueDay: 11, dueMonthOffset: 1, appliesTo: 'gst', companyIds: [], assignTo: 'client_staff', active: true }),
    );
  });

  it('refuses day 32 before anything is sent', async () => {
    const user = renderAt('/practice/tasks/repeating');
    await user.click(await screen.findByRole('button', { name: 'Add repeating work' }));
    const form = await screen.findByRole('dialog', { name: 'Add repeating work' });
    await user.type(within(form).getByRole('textbox', { name: /What has to be done/ }), 'Payroll');
    await user.type(within(form).getByRole('textbox', { name: /Due on day/ }), '32');
    await user.click(within(form).getByRole('button', { name: 'Add repeating work' }));
    expect(within(form).getByText('Enter a day from 1 to 31.')).toBeInTheDocument();
    expect(lastWrite()).toBeUndefined();
  });

  it('pausing keeps everything else about the work', async () => {
    const user = renderAt('/practice/tasks/repeating');
    await user.click(await screen.findByRole('button', { name: 'Actions for Monthly books' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Pause' }));
    await waitFor(() => expect(lastWrite()?.body).toMatchObject({ active: false, expectedVersion: 7, companyIds: [CLIENT.id], dueDay: 10, leadDays: 15, appliesTo: 'selected' }));
  });
});
