/* eslint-disable i18next/no-literal-string -- developer-only kit page (DEV builds only), English by design and never shipped */
import type { ColumnDef } from '@tanstack/react-table';
import { Inbox, Receipt, TrendingUp, Wallet } from 'lucide-react';
import { useState } from 'react';

import { formatMoney } from '../../shared/lib/money.js';
import {
  Alert,
  AreaChart,
  Badge,
  BarChart,
  Button,
  ChartCard,
  cn,
  ConfirmDialog,
  DataTable,
  DensityProvider,
  DescriptionList,
  DonutChart,
  Drawer,
  EmptyState,
  FormActions,
  FormField,
  FormGrid,
  FormSection,
  Input,
  Kbd,
  LineChart,
  PageHeader,
  PageSkeleton,
  RadioCards,
  SectionCard,
  SegmentedControl,
  StatCard,
  StatusChip,
  TableSkeleton,
  TableToolbar,
  toast,
} from '../../shared/ui/index.js';
import type { SortState, StatusChipTone } from '../../shared/ui/index.js';

/**
 * Developer-only kit page at `/__design` (T-4004 D12). Registered only when `import.meta.env.DEV`
 * is true, so it is not in the production bundle and not in the nav. Every figure here is static
 * sample data, labelled as such, and money goes through `formatMoney` on decimal strings.
 */

const TONES: StatusChipTone[] = ['neutral', 'info', 'warning', 'success', 'danger', 'primary'];

const COLOR_SWATCHES: Array<{ name: string; className: string }> = [
  { name: 'background', className: 'bg-background' },
  { name: 'surface', className: 'bg-surface' },
  { name: 'surface-muted', className: 'bg-surface-muted' },
  { name: 'surface-elevated', className: 'bg-surface-elevated' },
  { name: 'primary', className: 'bg-primary' },
  { name: 'primary-subtle', className: 'bg-primary-subtle' },
  { name: 'success', className: 'bg-success' },
  { name: 'warning', className: 'bg-warning' },
  { name: 'danger', className: 'bg-danger' },
  { name: 'info', className: 'bg-info' },
  { name: 'sidebar', className: 'bg-sidebar' },
  { name: 'sidebar-active', className: 'bg-sidebar-active' },
  { name: 'chart-1', className: 'bg-chart-1' },
  { name: 'chart-2', className: 'bg-chart-2' },
  { name: 'chart-3', className: 'bg-chart-3' },
  { name: 'chart-4', className: 'bg-chart-4' },
  { name: 'chart-5', className: 'bg-chart-5' },
  { name: 'chart-6', className: 'bg-chart-6' },
];

interface SampleRow {
  id: string;
  number: string;
  party: string;
  date: string;
  status: { tone: StatusChipTone; label: string };
  amount: string;
}

const SAMPLE_ROWS: SampleRow[] = [
  { id: '1', number: 'INV-0042', party: 'Sharma Traders', date: '05-04-2026', status: { tone: 'success', label: 'Paid' }, amount: '1250000.00' },
  { id: '2', number: 'INV-0043', party: 'Patel & Sons', date: '07-04-2026', status: { tone: 'warning', label: 'Partially paid' }, amount: '84500.50' },
  { id: '3', number: 'INV-0044', party: 'Gupta Enterprises', date: '09-04-2026', status: { tone: 'danger', label: 'Overdue' }, amount: '23000.00' },
  { id: '4', number: 'INV-0045', party: 'Iyer Stores', date: '12-04-2026', status: { tone: 'primary', label: 'Sent' }, amount: '9999.99' },
  { id: '5', number: 'INV-0046', party: 'Khan Brothers', date: '14-04-2026', status: { tone: 'neutral', label: 'Draft' }, amount: '0.00' },
];

const COLUMNS: ColumnDef<SampleRow, unknown>[] = [
  { id: 'number', header: 'Number', accessorKey: 'number', meta: { sortKey: 'number', mobile: 'title' } },
  { id: 'party', header: 'Party', accessorKey: 'party', meta: { mobile: 'subtitle' } },
  { id: 'date', header: 'Date', accessorKey: 'date', meta: { kind: 'date', mobile: 'detail' } },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => <StatusChip tone={row.original.status.tone}>{row.original.status.label}</StatusChip>,
    meta: { kind: 'status', mobile: 'detail', label: 'Status' },
  },
  {
    id: 'amount',
    header: 'Amount',
    cell: ({ row }) => formatMoney(row.original.amount),
    meta: { kind: 'money', mobile: 'detail', label: 'Amount' },
  },
];

const BAR_DATA = [
  { month: 'Apr', sales: 420000, purchases: 310000 },
  { month: 'May', sales: 510000, purchases: 365000 },
  { month: 'Jun', sales: 468000, purchases: 402000 },
  { month: 'Jul', sales: 590000, purchases: 388000 },
  { month: 'Aug', sales: 640000, purchases: 450000 },
  { month: 'Sep', sales: 705000, purchases: 470000 },
];
const DONUT_DATA = [
  { category: 'Rent', value: 120000 },
  { category: 'Salaries', value: 460000 },
  { category: 'Utilities', value: 38000 },
  { category: 'Travel', value: 54000 },
  { category: 'Other', value: 21000 },
];

/** Chart values arrive as numbers; format them as whole-rupee decimal strings so lakh/crore grouping applies. */
const chartMoney = (value: number): string => formatMoney(`${Math.round(value)}.00`);

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <SectionCard title={title}>
      <div className="flex flex-col gap-4">{children}</div>
    </SectionCard>
  );
}

function SampleTable({ density }: { density: 'compact' | 'comfortable' }) {
  const [sort, setSort] = useState<SortState | null>(null);
  return (
    <DensityProvider value={density}>
      <DataTable
        tableId={`design-${density}`}
        columns={COLUMNS}
        data={SAMPLE_ROWS}
        sort={sort}
        onSortChange={setSort}
        getRowId={(row) => row.id}
        maxHeight="none"
        totals={{ label: 'Page total', cells: { amount: <strong>{formatMoney('1367500.49')}</strong> } }}
      />
    </DensityProvider>
  );
}

export function DesignShowcasePage() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [segment, setSegment] = useState('all');
  const [radio, setRadio] = useState<string | null>('customer');
  const [loading, setLoading] = useState(false);

  return (
    <div className="flex flex-col gap-6" data-testid="design-showcase">
      <PageHeader
        title="Design kit"
        description="Every shared component in both themes and the active brand. Development only. All figures are sample data."
        primaryAction={<Button>Primary action</Button>}
      />

      <Alert tone="info" title="Sample data" description="Nothing on this page comes from the server." />

      <Block title="Colour tokens">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {COLOR_SWATCHES.map((swatch) => (
            <div key={swatch.name} className="flex flex-col gap-1.5">
              <div className={cn('h-10 rounded-md border border-border', swatch.className)} />
              <span className="text-xs text-text-muted">{swatch.name}</span>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Status chips and badges">
        <div className="flex flex-wrap gap-2">
          {TONES.map((tone) => (
            <StatusChip key={tone} tone={tone}>
              {tone}
            </StatusChip>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {TONES.map((tone) => (
            <StatusChip key={tone} tone={tone} size="md">
              {tone}
            </StatusChip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>neutral</Badge>
          <Badge variant="info">info</Badge>
          <Badge variant="success">success</Badge>
          <Badge variant="warning">warning</Badge>
          <Badge variant="danger">danger</Badge>
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </div>
      </Block>

      <Block title="Buttons">
        <div className="flex flex-wrap gap-2">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button loading={loading} onClick={() => { setLoading(true); window.setTimeout(() => setLoading(false), 1200); }}>
            Loading demo
          </Button>
          <Button disabled>Disabled</Button>
        </div>
      </Block>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Receivables" value={formatMoney('4820000.00')} icon={Wallet} trend={{ direction: 'up', tone: 'success', label: '+8.2% vs last month' }} />
        <StatCard label="Payables" value={formatMoney('1260500.75')} icon={Receipt} trend={{ direction: 'down', tone: 'danger', label: '-2.1% vs last month' }} />
        <StatCard label="Net profit" value={formatMoney('915000.00')} icon={TrendingUp} description="This quarter" />
        <StatCard label="Unknown figure" value="—" icon={Inbox} status="Coming soon" />
      </div>

      <Block title="Data table, comfortable density">
        <SampleTable density="comfortable" />
      </Block>
      <Block title="Data table, compact density">
        <SampleTable density="compact" />
      </Block>

      <Block title="Filter bar">
        <TableToolbar
          search={{ value: '', onChange: () => undefined, placeholder: 'Search invoices' }}
          filters={{
            fields: [{ type: 'select', name: 'status', label: 'Status', options: [{ value: 'overdue', label: 'Overdue' }] }],
            values: { status: 'overdue' },
            onApply: () => undefined,
          }}
          resultCount="128 invoices"
          start={
            <SegmentedControl
              aria-label="Status"
              options={[
                { value: 'all', label: 'All' },
                { value: 'open', label: 'Open' },
                { value: 'paid', label: 'Paid' },
              ]}
              value={segment}
              onValueChange={setSegment}
            />
          }
        />
      </Block>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Sales and purchases" description="Sample data">
          <BarChart
            data={BAR_DATA}
            categoryKey="month"
            categoryLabel="Month"
            series={[
              { key: 'sales', label: 'Sales', color: 'chart1' },
              { key: 'purchases', label: 'Purchases', color: 'chart2' },
            ]}
            valueFormatter={chartMoney}
            ariaLabel="Sales and purchases by month, sample data"
          />
        </ChartCard>
        <ChartCard title="Sales trend" description="Sample data">
          <LineChart
            data={BAR_DATA}
            categoryKey="month"
            categoryLabel="Month"
            series={[{ key: 'sales', label: 'Sales', color: 'chart1' }]}
            valueFormatter={chartMoney}
            ariaLabel="Sales trend by month, sample data"
          />
        </ChartCard>
        <ChartCard title="Cumulative purchases" description="Sample data">
          <AreaChart
            data={BAR_DATA}
            categoryKey="month"
            categoryLabel="Month"
            series={[{ key: 'purchases', label: 'Purchases', color: 'chart2' }]}
            valueFormatter={chartMoney}
            ariaLabel="Purchases by month, sample data"
          />
        </ChartCard>
        <ChartCard title="Expenses by category" description="Sample data">
          <DonutChart
            data={DONUT_DATA}
            categoryKey="category"
            categoryLabel="Category"
            valueKey="value"
            valueLabel="Amount"
            valueFormatter={chartMoney}
            ariaLabel="Expenses by category, sample data"
            centerLabel={<span className="text-sm text-text-muted">Total</span>}
          />
        </ChartCard>
      </div>

      <Block title="Empty states">
        <div className="grid gap-4 md:grid-cols-3">
          <EmptyState variant="page" icon={Inbox} title="No invoices yet" description="Invoices you create appear here." action={<Button>New invoice</Button>} />
          <EmptyState variant="search" title="No matches" description="Try clearing a filter." />
          <EmptyState variant="inline" title="Nothing to show" description="Compact, for cards." />
        </div>
      </Block>

      <Block title="Loading states">
        <TableSkeleton rows={3} columns={4} />
        <PageSkeleton variant="form" />
      </Block>

      <Block title="Forms">
        <FormSection title="Party and dates" description="Two columns from md.">
          <FormGrid>
            <FormField label="Customer" required hint="Start typing a name">
              <Input placeholder="Search customers" />
            </FormField>
            <FormField label="Amount" error="Enter an amount greater than zero">
              <Input className="text-right tabular-nums" defaultValue="0" />
            </FormField>
          </FormGrid>
          <RadioCards
            aria-label="Party type"
            value={radio}
            onValueChange={setRadio}
            options={[
              { value: 'customer', label: 'Customer', description: 'You sell to them' },
              { value: 'supplier', label: 'Supplier', description: 'You buy from them' },
              { value: 'both', label: 'Both' },
            ]}
          />
        </FormSection>
        <FormActions sticky={false} start={<Button variant="secondary">Cancel</Button>} end={<Button>Post invoice</Button>} />
        <DescriptionList
          items={[
            { label: 'Number', value: 'INV-0042' },
            { label: 'Amount', value: <span className="tabular-nums">{formatMoney('1250000.00')}</span> },
          ]}
        />
      </Block>

      <Block title="Overlays and feedback">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setDrawerOpen(true)}>Open drawer</Button>
          <Button variant="danger" onClick={() => setConfirmOpen(true)}>Open confirm</Button>
          <Button variant="secondary" onClick={() => toast({ tone: 'success', title: 'Saved', description: 'Sample toast' })}>Success toast</Button>
          <Button variant="secondary" onClick={() => toast({ tone: 'danger', title: 'Something failed', description: 'Sample toast' })}>Danger toast</Button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Alert tone="success" title="Posted" description="Voucher posted to the books." />
          <Alert tone="warning" title="Period locked" description="Edits are blocked before 31-03-2026." />
          <Alert tone="danger" title="Could not save" description="Check the highlighted fields." />
          <Alert tone="info" title="Heads up" description="A neutral note." />
        </div>
      </Block>

      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} title="Quick create" description="Right-side panel" footer={<Button onClick={() => setDrawerOpen(false)}>Done</Button>}>
        <p className="text-sm text-text-muted">Drawer body.</p>
      </Drawer>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        tone="danger"
        title="Void invoice INV-0042"
        description="This voids the invoice and posts a reversal."
        confirmLabel="Void invoice"
        onConfirm={() => setConfirmOpen(false)}
      />
    </div>
  );
}
