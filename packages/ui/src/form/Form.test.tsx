import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Form } from './Form.js';
import type { FormProps } from './Form.js';
import { FormDialog } from './FormDialog.js';
import { FormProblem } from './FormProblem.js';
import { FormRuntimeProvider } from './FormRuntime.js';
import type { FormRuntime } from './FormRuntime.js';
import type { FieldOption, FormFieldConfig } from './types.js';
import { Drawer } from '../components/Drawer.js';
import { renderWithText } from '../testing/renderWithText.js';

const runtime: FormRuntime = {
  problemText: ({ code, params }) => (params ? `${code} ${JSON.stringify(params)}` : code),
  readSchemaIssue: () => ({ code: 'FROM_SCHEMA' }),
  readError: (error) => ({ message: (error as Error).message, fields: (error as { fields?: Record<string, { code: string }> }).fields }),
};

function show<V extends object>(props: Partial<FormProps<V, unknown>> & { fields?: FormFieldConfig<V>[]; initialValues: V }) {
  const onSubmit = vi.fn();
  renderWithText(
    <FormRuntimeProvider value={runtime}>
      <Form<V, unknown> onSubmit={onSubmit} {...props} />
    </FormRuntimeProvider>,
  );
  return { onSubmit, user: userEvent.setup() };
}
const save = () => screen.getByRole('button', { name: 'Save' });
const cities = (...names: string[]): FieldOption[] => names.map((n) => ({ value: n.toLowerCase(), label: n }));

async function pick(user: ReturnType<typeof userEvent.setup>, field: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('Form inputs', () => {
  it('draws every kind of input from its type and sends what was filled in', async () => {
    const { user, onSubmit } = show({
      initialValues: { name: '', note: '', days: '', amount: '', due: '', type: '', tags: [] as string[], agreed: false, alerts: false, size: '', rights: [] as string[], side: 'dr', plan: 'silver', range: { from: null, to: null } },
      fields: [
        { name: 'name', type: 'text', label: 'Name' },
        { name: 'note', type: 'textarea', label: 'Note' },
        { name: 'days', type: 'number', label: 'Days' },
        { name: 'amount', type: 'money', label: 'Amount' },
        { name: 'due', type: 'date', label: 'Due' },
        { name: 'type', type: 'select', label: 'Type', options: cities('Goods', 'Service') },
        { name: 'tags', type: 'multiSelect', label: 'Tags', addLabel: 'Add tag', options: cities('Red', 'Blue') },
        { name: 'agreed', type: 'checkbox', label: 'Agreed' },
        { name: 'alerts', type: 'switch', label: 'Alerts' },
        { name: 'size', type: 'radio', label: 'Size', options: cities('Small', 'Large') },
        { name: 'rights', type: 'checkboxGroup', label: 'Rights', options: cities('Read', 'Write') },
        { name: 'side', type: 'segmented', label: 'Side', options: cities('Dr', 'Cr') },
        { name: 'plan', type: 'radioCards', label: 'Plan', options: cities('Silver', 'Gold') },
        { name: 'range', type: 'dateRange', label: 'Period' },
      ],
    });
    await user.type(screen.getByLabelText('Name'), 'Asha');
    await user.type(screen.getByLabelText('Note'), 'Hello');
    await user.type(screen.getByLabelText('Days'), '3x0');
    await user.type(screen.getByLabelText('Amount'), '1,250');
    await user.type(screen.getByLabelText('Due'), '2026-04-01');
    await pick(user, 'Type', 'Service');
    await user.click(screen.getByRole('button', { name: 'Tags' }));
    await user.click(await screen.findByRole('button', { name: 'Blue' }));
    await user.keyboard('{Escape}');
    for (const name of ['Agreed', 'Write']) await user.click(screen.getByRole('checkbox', { name }));
    await user.click(screen.getByRole('switch', { name: 'Alerts' }));
    for (const name of ['Large', 'Cr', 'Gold']) await user.click(screen.getByRole('radio', { name }));
    await user.click(save());
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({
      name: 'Asha', note: 'Hello', days: 30, amount: '1250.00', due: '2026-04-01', type: 'service', tags: ['blue'], agreed: true, alerts: true, size: 'large', rights: ['write'], side: 'cr', plan: 'gold', range: { from: null, to: null },
    });
  });

  it('sends blanks as null, a picked record as its id, and names what changed', async () => {
    const { user, onSubmit } = show({
      initialValues: { name: 'Old', note: '', party: { id: 'p1', name: 'Asha' } },
      fields: [
        { name: 'name', type: 'text', label: 'Name' },
        { name: 'note', type: 'text', label: 'Note' },
      ],
    });
    await user.type(screen.getByLabelText('Name'), 'er');
    await user.click(save());
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Older', note: null, party: 'p1' }, expect.objectContaining({ changed: ['name'] }));
  });

  it('keeps an empty choice such as None', async () => {
    const { user, onSubmit } = show({ initialValues: { rate: 'gst' }, fields: [{ name: 'rate', type: 'select', label: 'Rate', options: [{ value: '', label: 'None' }, { value: 'gst', label: 'GST' }] }] });
    await pick(user, 'Rate', 'None');
    expect(screen.getByRole('combobox', { name: 'Rate' })).toHaveTextContent('None');
    await user.click(save());
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({ rate: null });
  });

  it('shows what was typed in a password box on request', async () => {
    const { user } = show({ initialValues: { secret: '' }, fields: [{ name: 'secret', type: 'password', label: 'Password' }] });
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show what you typed' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
  });

  it('adds files and takes one out again', async () => {
    const { user, onSubmit } = show({ initialValues: { bills: [] as File[] }, fields: [{ name: 'bills', type: 'file', label: 'Bills', multiple: true, required: true }] });
    await user.click(save());
    expect(screen.getByText('FILE_REQUIRED')).toBeInTheDocument();
    const [a, b] = [new File(['a'], 'a.pdf'), new File(['b'], 'b.pdf')];
    await user.upload(screen.getByLabelText(/^Bills/), [a, b]);
    await user.click(screen.getByRole('button', { name: 'Remove a.pdf' }));
    await user.click(save());
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({ bills: [b] });
  });

  it('lets a screen draw its own control and still wires the label and the error to it', async () => {
    const { user } = show({
      initialValues: { colour: '' },
      fields: [{ name: 'colour', type: 'custom', label: 'Colour', required: true, render: ({ value, onChange }) => <input value={value as string} onChange={(e) => onChange(e.target.value)} /> }],
    });
    await user.click(save());
    expect(screen.getByLabelText(/^Colour/)).toHaveAttribute('aria-invalid', 'true');
    await user.type(screen.getByLabelText(/^Colour/), 'x');
    expect(screen.getByLabelText(/^Colour/)).not.toHaveAttribute('aria-invalid');
  });
});

describe('Form checks', () => {
  it.each([
    ['required', { required: true }, '', 'REQUIRED'],
    ['minLength', { validation: { minLength: 3 } }, 'ab', 'TOO_SHORT {"min":3}'],
    ['pattern', { validation: { pattern: /^\d+$/ } }, 'ab', 'FORMAT_INVALID'],
    ['pattern with its own words', { validation: { pattern: /^\d+$/, message: 'Digits please' } }, 'ab', 'Digits please'],
    ['min', { type: 'money', validation: { min: 100 } }, '99.99', 'TOO_SMALL {"min":100}'],
    ['max', { type: 'money', validation: { max: '9007199254740993.01' } }, '9007199254740993.02', 'TOO_LARGE {"max":"9007199254740993.01"}'],
    ['earliest date', { type: 'date', validation: { min: '2026-04-01' } }, '2026-03-31', 'DATE_INVALID'],
    ['custom', { validation: { custom: (v: unknown) => (v === 'ab' ? 'Not that one' : undefined) } }, 'ab', 'Not that one'],
  ] as [string, object, string, string][])('%s', async (_name, rule, typed, message) => {
    const { user, onSubmit } = show({ initialValues: { a: typed }, fields: [{ name: 'a', type: 'text', label: 'Field', ...rule }] });
    await user.click(save());
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('moves to the first input to fix, lists them all, and clears each as it is fixed', async () => {
    const { user } = show({
      initialValues: { a: 'fine', b: '', c: '' },
      fields: [
        { name: 'a', type: 'text', label: 'First', required: true },
        { name: 'b', type: 'text', label: 'Second', required: true },
        { name: 'c', type: 'text', label: 'Third', required: true },
      ],
    });
    await user.click(save());
    const banner = screen.getByRole('alert');
    expect(banner).toHaveTextContent('Please check these fields');
    expect(screen.getByLabelText(/^Second/)).toHaveFocus();
    await user.click(within(banner).getByRole('button', { name: 'Third' }));
    expect(screen.getByLabelText(/^Third/)).toHaveFocus();
    await user.type(screen.getByLabelText(/^Third/), 'x');
    await user.type(screen.getByLabelText(/^Second/), 'x');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('checks the shared schema too, and does not hide a problem that belongs to no input', async () => {
    const schema = { safeParse: () => ({ success: false as const, error: { issues: [{ path: ['a'] }, { path: ['elsewhere'] }] } }) };
    const { user, onSubmit } = show({ initialValues: { a: 'x' }, schema, fields: [{ name: 'a', type: 'text', label: 'Field' }] });
    await user.click(save());
    expect(screen.getAllByText('FROM_SCHEMA')).toHaveLength(2);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('skips the checks of a hidden input', async () => {
    const { user, onSubmit } = show({
      initialValues: { on: false, detail: '' },
      fields: [
        { name: 'on', type: 'checkbox', label: 'On' },
        { name: 'detail', type: 'text', label: 'Detail', required: true, show: (v) => v.on },
      ],
    });
    await user.click(screen.getByLabelText('On'));
    await user.click(save());
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText('On'));
    await user.click(save());
    expect(onSubmit).toHaveBeenCalled();
  });
});

describe('Form saving', () => {
  const one: FormFieldConfig<{ name: string }>[] = [{ name: 'name', type: 'text', label: 'Name' }];

  it('shows why a save was refused, on the input it is about', async () => {
    const onSubmit = vi.fn(async () => {
      throw Object.assign(new Error('Name is taken'), { fields: { name: { code: 'ALREADY_EXISTS' } } });
    });
    const { user } = show({ initialValues: { name: 'A' }, fields: one, onSubmit });
    await user.click(save());
    expect(await screen.findByText('Name is taken')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('ALREADY_EXISTS');
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus());
  });

  it('sends once however often Save is pressed', async () => {
    let finish = () => undefined as void;
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { user } = show({ initialValues: { name: 'A' }, fields: one, onSubmit });
    await user.dblClick(save());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Name')).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.getByLabelText('Name')).toBeEnabled());
  });

  it('asks before throwing typed work away, and only then', async () => {
    const onCancel = vi.fn();
    const { user } = show({ initialValues: { name: 'A' }, fields: one, onCancel });
    await user.type(screen.getByLabelText('Name'), 'b');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('closes at once when what was typed is back to how it was', async () => {
    const onCancel = vi.fn();
    const { user } = show({ initialValues: { name: 'A' }, fields: one, onCancel });
    await user.type(screen.getByLabelText('Name'), 'b{Backspace}');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('can be read but not changed', () => {
    show({ initialValues: { name: 'A' }, fields: one, readOnly: true });
    expect(screen.getByLabelText('Name')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });
});

describe('Form lists from the server', () => {
  const place = { state: '', city: '' };
  const stateField: FormFieldConfig<typeof place> = { name: 'state', type: 'select', label: 'State', options: cities('Gujarat', 'Kerala') };

  it('waits for the parent, loads its list, and clears the old choice when the parent changes', async () => {
    const loadOptions = vi.fn(async (v: typeof place) => (v.state === 'gujarat' ? cities('Surat') : cities('Kochi')));
    const { user, onSubmit } = show({ initialValues: place, fields: [stateField, { name: 'city', type: 'select', label: 'City', dependsOn: ['state'], loadOptions }] });
    expect(screen.getByRole('combobox', { name: 'City' })).toBeDisabled();
    expect(loadOptions).not.toHaveBeenCalled();

    await pick(user, 'State', 'Gujarat');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'City' })).toBeEnabled());
    await pick(user, 'City', 'Surat');
    await pick(user, 'State', 'Kerala');
    await waitFor(() => expect(loadOptions).toHaveBeenCalledTimes(2));
    await user.click(save());
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({ state: 'kerala', city: null });
  });

  it('keeps a saved choice when the form opens', async () => {
    show({ initialValues: { state: 'gujarat', city: 'surat' }, fields: [stateField, { name: 'city', type: 'select', label: 'City', dependsOn: ['state'], loadOptions: async () => cities('Surat') }] });
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'City' })).toHaveTextContent('Surat'));
  });

  it('says when a list fails and loads it again on request', async () => {
    const loadOptions = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(cities('Surat'));
    const { user } = show({ initialValues: place, fields: [{ name: 'city', type: 'multiSelect', label: 'City', addLabel: 'Add city', loadOptions }] });
    expect(await screen.findByText('The list could not be loaded.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'City' })).toBeEnabled();
  });

  it('searches as the person types and keeps the choice when a later search leaves it out', async () => {
    const searchOptions = vi.fn(async (text: string) => cities('Surat', 'Kochi', 'Pune').filter((c) => c.value.startsWith(text)));
    const { user, onSubmit } = show({ initialValues: { city: 'surat' }, fields: [{ name: 'city', type: 'combobox', label: 'City', searchOptions, selectedOption: { value: 'surat', label: 'Surat' } }] });
    const box = screen.getByRole('combobox', { name: 'City' });
    expect(box).toHaveValue('Surat');
    await user.clear(box);
    await user.type(box, 'ko');
    await waitFor(() => expect(searchOptions).toHaveBeenLastCalledWith('ko', expect.anything(), expect.anything()));
    await user.click(await screen.findByRole('option', { name: 'Kochi' }));
    await user.click(save());
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({ city: 'kochi' });
  });

  it('says a blank input is needed in the words it was given', async () => {
    const { user, onSubmit } = show({ initialValues: { company: '' }, fields: [{ name: 'company', type: 'text', label: 'Company', required: 'Choose a company.' }] });
    await user.click(save());
    expect(screen.getByText('Choose a company.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Company/ })).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('puts the words of a FormProblem under the input it names', async () => {
    const { user, onSubmit } = show({ initialValues: { name: 'Both' }, fields: [{ name: 'name', type: 'text', label: 'Name' }] });
    onSubmit.mockRejectedValueOnce(new FormProblem({ name: 'That name is taken.' }));
    await user.click(save());
    expect(await screen.findByText('That name is taken.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Name/ })).toBeInvalid();
  });

  it('is asked first when the window around it closes', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderWithText(
      <Drawer open onOpenChange={onClose} title="New">
        <Form initialValues={{ name: '' }} fields={[{ name: 'name', type: 'text', label: 'Name' }]} onCancel={onClose} onSubmit={vi.fn()} />
      </Drawer>,
    );
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'a');
    await user.keyboard('{Escape}');
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('FormDialog', () => {
  it('asks before the X throws typed work away, and starts afresh when opened again', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    const dialog = (open: boolean) => (
      <FormDialog open={open} onClose={onClose} title="Rename" initialValues={{ name: 'Old' }} onSubmit={vi.fn()} fields={[{ name: 'name', type: 'text', label: 'Name' }]} />
    );
    const { rerender } = renderWithText(dialog(true));
    await user.type(screen.getByLabelText('Name'), ' and new');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: /discard/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(dialog(false));
    rerender(dialog(true));
    expect(screen.getByLabelText('Name')).toHaveValue('Old');
  });

  it('says a broken rule in the words it was given', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    renderWithText(
      <FormDialog
        onClose={vi.fn()}
        title="Due day"
        submitLabel={({ day }) => `Save ${day}`}
        initialValues={{ day: '32' }}
        onSubmit={onSubmit}
        fields={[{ name: 'day', type: 'number', label: 'Day', validation: { min: 1, max: 31, message: 'Enter a day from 1 to 31.' } }]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Save 32' }));
    expect(screen.getByText('Enter a day from 1 to 31.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
