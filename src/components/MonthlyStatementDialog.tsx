import { useEffect, useMemo, useState } from 'react'
import { htmlToPdfBlob } from '../utils/statement'
import { monthlyStatementHtml, type StatementAgency } from '../utils/monthlyStatement'
import type { CustomerMonth } from '../utils/monthlyReport'
import { formatCurrency } from '../utils/format'
import { ChevronLeftIcon, DownloadIcon } from './icons'

interface Props {
  row: CustomerMonth | null
  onClose: () => void
  productNames: Map<number, string>
  /** e.g. "November 2026" */
  monthTitle: string
  /** Last day before the month, e.g. "31 Oct 2026" */
  openingLabel: string
  agency: StatementAgency | null
}

export function MonthlyStatementDialog({ row, onClose, productNames, monthTitle, openingLabel, agency }: Props) {
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null)
  const [building, setBuilding] = useState(false)

  const html = useMemo(
    () => (row ? monthlyStatementHtml(row, productNames, monthTitle, openingLabel, agency) : ''),
    [row, productNames, monthTitle, openingLabel, agency],
  )

  // Build the PDF ahead of time so Share can fire inside the tap gesture.
  useEffect(() => {
    setPdfBlob(null)
    if (!html) return
    let cancelled = false
    setBuilding(true)
    htmlToPdfBlob(html)
      .then((b) => !cancelled && setPdfBlob(b))
      .catch(() => !cancelled && setPdfBlob(null))
      .finally(() => !cancelled && setBuilding(false))
    return () => {
      cancelled = true
    }
  }, [html])

  if (!row) return null

  const filename = `${row.customer.name.replace(/[^\w]+/g, '-')}-${monthTitle.replace(/\s+/g, '-')}-statement.pdf`
  const summary = `${agency?.name || 'Statement'} — ${row.customer.name}, ${monthTitle}: ${row.cylindersSold} cylinders sold, ${row.emptiesReceived} empties returned, ${formatCurrency(row.closingDue)} due`

  function download() {
    if (!pdfBlob) return
    const url = URL.createObjectURL(pdfBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  async function share() {
    if (!pdfBlob) return
    const file = new File([pdfBlob], filename, { type: 'application/pdf' })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `${monthTitle} statement`, text: summary })
      } catch {
        // share sheet dismissed
      }
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, '_blank')
    }
  }

  function print() {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
    const win = window.open(url, '_blank')
    if (win) setTimeout(() => { win.print(); URL.revokeObjectURL(url) }, 600)
    else URL.revokeObjectURL(url)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-cream md:left-1/2 md:w-[430px] md:-translate-x-1/2"
      style={{ animation: 'sheetSlideUp 0.28s ease-out' }}
      role="dialog"
      aria-modal="true"
      aria-label={`${monthTitle} statement for ${row.customer.name}`}
    >
      <header className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close statement"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface shadow-card active:scale-95"
        >
          <ChevronLeftIcon size={18} color="#6E655A" strokeWidth={2.4} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-subtle">{monthTitle} statement</p>
          <p className="truncate font-display text-[18px] font-bold leading-tight text-ink">{row.customer.name}</p>
        </div>
      </header>

      <div className="min-h-0 flex-1 px-4 pb-3">
        <iframe
          title="Statement preview"
          srcDoc={html}
          className="h-full w-full rounded-[14px] border border-borderMuted bg-white shadow-card"
        />
      </div>

      <div className="flex shrink-0 gap-2 rounded-t-[22px] bg-surface px-4 pb-5 pt-3 shadow-float">
        <Action label="Share" onClick={share} disabled={!pdfBlob} busy={building} primary />
        <Action label="Print" onClick={print} />
        <Action label="Download" onClick={download} disabled={!pdfBlob} busy={building} icon={<DownloadIcon size={15} color="#1F1813" />} />
      </div>
    </div>
  )
}

function Action({
  label, onClick, disabled = false, busy = false, primary = false, icon,
}: {
  label: string; onClick: () => void; disabled?: boolean; busy?: boolean; primary?: boolean; icon?: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-[14px] py-[13px] text-[13px] font-extrabold transition active:scale-[0.98] disabled:opacity-50 ${
        primary ? 'bg-gradient-to-br from-accentSoft to-accent text-white shadow-glow' : 'bg-cream text-ink'
      }`}
    >
      {icon}
      {busy && disabled ? 'Preparing…' : label}
    </button>
  )
}
