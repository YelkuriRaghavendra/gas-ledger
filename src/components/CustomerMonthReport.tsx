import { useMemo, useState } from 'react'
import { HeroCard, HeroCardStats } from './HeroCard'
import { ChevronRightIcon, DownloadIcon, SearchIcon, XIcon } from './icons'
import { useMonthlyCustomerReport } from '../hooks/useMonthlyCustomerReport'
import { useAgencySettings } from '../hooks/useAgencySettings'
import { MonthlyStatementDialog } from './MonthlyStatementDialog'
import { isActive, monthTotals, monthlyReportCsv, type CustomerMonth } from '../utils/monthlyReport'
import { formatCurrency } from '../utils/format'

type Filter = 'active' | 'due' | 'all'
type Sort = 'billed' | 'due' | 'name'

interface Props {
  year: number
  month: number
  monthLabel: string
  /** Ex-GST profit per customer for the month; null for staff, who must not see profit. */
  profit: Map<number, number> | null
}

export function CustomerMonthReport({ year, month, monthLabel, profit }: Props) {
  const { rows, productNames, loading, error } = useMonthlyCustomerReport(year, month)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('active')
  const [sort, setSort] = useState<Sort>('billed')
  const [open, setOpen] = useState<number | null>(null)
  const { data: settings } = useAgencySettings()

  const agency = useMemo(() => {
    if (!settings) return null
    const address =
      [settings.address_line1, settings.address_line2, settings.city, settings.pincode].filter(Boolean).join(', ') ||
      settings.business_address
    return { name: settings.business_name, phone: settings.business_phone, address }
  }, [settings])
  const monthTitle = new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const openingLabel = new Date(year, month - 1, 0).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

  const totals = useMemo(() => monthTotals(rows), [rows])
  const counts = useMemo(
    () => ({
      active: rows.filter(isActive).length,
      due: rows.filter((r) => r.closingDue > 0).length,
      all: rows.length,
    }),
    [rows],
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows
      .filter((r) => (filter === 'active' ? isActive(r) : filter === 'due' ? r.closingDue > 0 : true))
      .filter(
        (r) =>
          !q ||
          r.customer.name.toLowerCase().includes(q) ||
          (r.customer.phone ?? '').includes(q) ||
          (r.customer.address ?? '').toLowerCase().includes(q),
      )
      .sort((a, b) =>
        sort === 'name'
          ? a.customer.name.localeCompare(b.customer.name)
          : sort === 'due'
            ? b.closingDue - a.closingDue
            : b.billed - a.billed || b.closingDue - a.closingDue,
      )
  }, [rows, filter, search, sort])

  function downloadCsv() {
    const csv = monthlyReportCsv(visible, profit)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `customer-report-${year}-${String(month).padStart(2, '0')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) return <p className="text-muted">Loading…</p>
  if (error) return <p className="text-red-600">{error}</p>

  return (
    <>
      <HeroCard className="p-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.5px] text-[#C9BBA8]">Collected in {monthLabel}</p>
        <p className="mt-1 font-display text-[38px] font-bold leading-none tracking-[-1px]">
          {formatCurrency(totals.collected)}
        </p>
        <p className="mt-[9px] text-[12.5px] font-semibold text-mutedOnDark">
          {totals.activeCustomers} active customers · {totals.cylindersSold} cylinders · {totals.emptiesReceived} empties back
        </p>
        <HeroCardStats className="border-t border-white/[.14] pt-[12px]">
          <div>
            <p className="text-[10px] font-semibold text-mutedOnDark">Billed</p>
            <p className="mt-[1px] font-display text-[16px] font-semibold text-white">{formatCurrency(totals.billed)}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-mutedOnDark">On credit</p>
            <p className="mt-[1px] font-display text-[16px] font-semibold text-[#EF9F27]">{formatCurrency(totals.credit)}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-mutedOnDark">Due at month end</p>
            <p className="mt-[1px] font-display text-[16px] font-semibold text-[#F08A7A]">{formatCurrency(totals.closingDue)}</p>
          </div>
        </HeroCardStats>
      </HeroCard>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Tile label="Payments" value={formatCurrency(totals.paymentsReceived)} />
        <Tile label="Paid on spot" value={formatCurrency(totals.paidOnSpot)} />
        <Tile label="Opening due" value={formatCurrency(totals.openingDue)} />
        <Tile label="Sales" value={String(totals.saleCount)} />
        <Tile label="Returns" value={String(totals.returnCount)} />
        <Tile label="Empties held" value={String(totals.closingEmpties)} />
      </div>

      <div className="mt-4 flex items-center gap-2">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2">
            <SearchIcon size={16} />
          </span>
          <input
            type="search"
            placeholder="Search customer"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-[44px] w-full rounded-[14px] border-[1.5px] border-borderMuted bg-surface pl-10 pr-8 text-[14px] font-semibold text-ink shadow-card"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-subtle"
            >
              <XIcon size={15} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={downloadCsv}
          disabled={visible.length === 0}
          aria-label="Download CSV"
          className="flex h-[44px] items-center gap-1.5 rounded-[14px] bg-ink px-3 text-[12px] font-bold text-white shadow-card active:scale-95 disabled:opacity-40"
        >
          <DownloadIcon size={16} /> CSV
        </button>
      </div>

      <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto pb-1">
        <Chip active={filter === 'active'} onClick={() => setFilter('active')}>Active ({counts.active})</Chip>
        <Chip active={filter === 'due'} onClick={() => setFilter('due')}>With dues ({counts.due})</Chip>
        <Chip active={filter === 'all'} onClick={() => setFilter('all')}>All ({counts.all})</Chip>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          aria-label="Sort customers"
          className="ml-auto shrink-0 rounded-full border border-borderMuted bg-surface px-3 py-1.5 text-xs font-bold text-muted"
        >
          <option value="billed">Top billed</option>
          <option value="due">Highest due</option>
          <option value="name">Name</option>
        </select>
      </div>

      <div className="mt-2 space-y-2">
        {visible.length === 0 && (
          <p className="rounded-[16px] bg-surface p-4 text-[13px] text-muted shadow-card">
            No customers match for {monthLabel}.
          </p>
        )}
        {visible.map((r) => (
          <CustomerCard key={r.customer.id} row={r} onOpen={() => setOpen(r.customer.id)} />
        ))}
      </div>

      <MonthlyStatementDialog
        row={rows.find((r) => r.customer.id === open) ?? null}
        onClose={() => setOpen(null)}
        productNames={productNames}
        monthTitle={monthTitle}
        openingLabel={openingLabel}
        agency={agency}
      />
    </>
  )
}

function CustomerCard({ row: r, onOpen }: { row: CustomerMonth; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full rounded-[16px] bg-surface p-3 text-left shadow-card active:scale-[0.99]"
    >
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-[14px] font-bold text-ink">{r.customer.name}</p>
        <span className="flex items-center gap-[2px] text-[11px] font-bold text-accent">
          Statement <ChevronRightIcon size={13} />
        </span>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1 text-center">
        <Stat label="Sold" value={String(r.cylindersSold)} color="#C24B1A" />
        <Stat label="Returned" value={String(r.emptiesReceived)} color="#1D7A4A" />
        <Stat label="Billed" value={formatCurrency(r.billed)} />
        <Stat
          label="Due"
          value={r.closingDue < 0 ? `−${formatCurrency(-r.closingDue)}` : formatCurrency(r.closingDue)}
          color={r.closingDue > 0 ? '#A32D2D' : '#1D9E75'}
        />
      </div>
      <p className="mt-2 text-[11px] font-semibold text-subtle">
        {formatCurrency(r.openingDue)} previous + {formatCurrency(r.credit)} credit − {formatCurrency(r.paymentsReceived)} paid
        = {formatCurrency(r.closingDue)}
      </p>
    </button>
  )
}

function Stat({ label, value, color = '#1F1813' }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded-[10px] bg-cream px-1 py-[6px]">
      <p className="text-[9.5px] font-bold uppercase tracking-[0.3px] text-muted">{label}</p>
      <p className="mt-[1px] truncate font-display text-[13px] font-bold" style={{ color }}>{value}</p>
    </div>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
        active ? 'bg-ink text-white shadow-card' : 'border border-borderMuted bg-surface text-muted'
      }`}
    >
      {children}
    </button>
  )
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] bg-surface px-3 py-[11px] shadow-card">
      <p className="text-[10px] font-bold uppercase tracking-[0.4px] text-muted">{label}</p>
      <p className="mt-[2px] font-display text-[15px] font-bold text-ink">{value}</p>
    </div>
  )
}
