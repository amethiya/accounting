# The reusable form

Every form in the web app and the admin portal is drawn by one component, `Form`. You give it a list of inputs. It draws them, checks them, shows the errors, saves, and asks before typed work is thrown away.

Code: `packages/ui/src/form`. Import everything from `shared/ui`.

## A form

```tsx
<Form
  initialValues={{ name: '', stateCode: '', tags: [] as string[] }}
  fields={[
    { name: 'name', type: 'text', label: t('name'), required: true, validation: { maxLength: 80 } },
    { name: 'stateCode', type: 'select', label: t('state'), options: states },
    { name: 'tags', type: 'multiSelect', label: t('tags'), options: tags },
  ]}
  onSubmit={(body) => saveParty(body)}
  onCancel={close}
/>
```

To add an input, add a line to `fields`. To change what kind it is, change `type`.

`FormDialog` is the same form in a window. It takes everything `Form` takes, plus `title`, `description` and `onClose`.

## Kinds of input

| `type` | Shows | Value |
| --- | --- | --- |
| `text` `email` `phone` `password` `textarea` | a text box | text |
| `number` | whole numbers | text of digits, sent as a number |
| `money` `rate` `quantity` `percent` `decimal` | figures, never rounded | text such as `"1250.00"` |
| `date` `month` `time` | a date or time | text such as `"2026-04-01"` |
| `dateRange` | two dates | `{ from, to }` |
| `select` | one choice, short list | text |
| `combobox` | one choice, long list, found by typing | text |
| `multiSelect` `checkboxGroup` | several choices | list of text |
| `radio` `radioCards` `segmented` | one choice, all visible | text |
| `checkbox` `switch` | yes or no | true or false |
| `file` | files | list of files |
| `custom` | your own control, through `render` | anything |

Each kind is also a small component on its own (`Input`, `Select`, `MultiSelect`, `RadioGroup`, `Checkbox`, ...). For a new kind, add its name to `FieldType` in `types.ts` and one `case` in `FieldControl.tsx`.

## Choices from the server

Already fetched: `options={...}`, and `optionsLoading` while waiting. Or let the input fetch them:

```tsx
{ name: 'state', type: 'select', label: 'State', loadOptions: () => getStates() },
// Waits for the state. Clears and loads again when the state changes.
{ name: 'city', type: 'select', label: 'City', dependsOn: ['state'], loadOptions: ({ state }) => getCities(state) },
// A very long list: asks the server as the person types.
{ name: 'party', type: 'combobox', label: 'Party', searchOptions: (typed) => findParties(typed) },
```

`loadOptions` answers a list of `{ value, label }`. The input shows "Loading", and "Try again" if it fails.

## Checking

- `required: true`, or your own words: `required: t('chooseCompany')`.
- `validation`: `minLength`, `maxLength`, `min`, `max`, `pattern`, and `message` to word it yourself.
- `validation.custom`: a function that answers the error text, or nothing.
- `schema`: the Zod schema shared with the server. Prefer it when there is one.

Errors the server sends for an input appear under that input. To put one there yourself, throw `new FormProblem({ name: t('nameTaken') })` in `onSubmit`.

## Inputs that depend on each other

- `show: (values) => values.kind === 'gst'` hides an input until it is needed. Hidden inputs are not checked.
- `disabled`, `hint`, `placeholder`, `required` and `options` can also be a function of the values.
- `derive: (change, values) => ...` fills in other values, such as the state from the GSTIN. Answer the whole change: `{ ...change, stateCode }`.

## Other settings

- `sections` instead of `fields` groups the inputs under titles.
- `columns`: 1, 2 or 3. `wide: true` gives one input the whole row.
- `toBody` decides what is checked and sent. Without it, blanks become `null`.
- `actions`: `'inline'`, `'bar'` (always in view), `false`, or your own buttons.
- `onValuesChange` tells the page what is typed so far, for a preview beside the form.
- `children` draws anything else under the inputs, such as a total.
- To show another record in the same place, give the form a new `key`.
- Inside a `Dialog`, `Drawer` or `Sheet`, the X and Escape ask first when something was typed. This needs only `onCancel`.

## Where it is not used

Screens that are not a list of inputs keep their own code: entries with lines (invoices, bills, vouchers, stock), the budget and number-series grids, shop billing, sharing and reminder messages, chat boxes, the new-partner steps, pasting many clients, logins for many customers at once, and the branding editor. They still use the same small inputs.
