import { esc } from './statement'
import { formatCurrency } from './format'
import type { CustomerMonth, ReportBill } from './monthlyReport'

/** One line of the month's ledger, in date order, with the running due after it. */
export interface LedgerRow {
  bill: ReportBill
  date: string
  details: string
  /** Full cylinders given to the customer. */
  sold: number
  /** Empties taken back (sale swaps + returns; surrenders excluded). */
  returned: number
  surrendered: number
  /** Value of the sale bill. */
  billAmount: number
  /** Money received on this line: spot payment on a sale, or a payment. */
  received: number
  /** Amount due after this line. */
  balance: number
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' })
}

const METHOD: Record<string, string> = { cash: 'Cash', upi: 'UPI', vitran: 'Vitran' }

export function statementLedger(r: CustomerMonth, productNames: Map<number, string>): LedgerRow[] {
  let balance = r.openingDue
  return r.bills.map((b) => {
    let sold = 0
    let returned = 0
    let surrendered = 0
    const parts: string[] = []
    for (const l of b.bill_lines ?? []) {
      const name = productNames.get(l.product_id) ?? 'Cylinder'
      if (b.type === 'sale') {
        sold += l.qty
        if (!b.surrender) returned += l.empties
        parts.push(`${l.qty} × ${name}`)
      } else if (b.type === 'return') {
        if (b.surrender) surrendered += l.qty
        else returned += l.qty
        parts.push(`${l.qty} × ${name}`)
      } else if (b.type === 'opening') {
        parts.push(`${l.qty} × ${name}`)
      }
    }

    let billAmount = 0
    let received = 0
    let details: string
    if (b.type === 'sale') {
      billAmount = b.total_amount
      if (b.paid) received = b.total_amount
      else balance += b.total_amount
      details = `Sale · ${parts.join(', ')}${b.paid ? ` · paid${b.method ? ` (${METHOD[b.method]})` : ''}` : ' · on credit'}`
    } else if (b.type === 'payment') {
      received = b.total_amount
      balance -= b.total_amount
      details = `Payment received${b.method ? ` · ${METHOD[b.method]}` : ''}`
    } else if (b.type === 'return') {
      details = `${b.surrender ? 'Surrender' : 'Empties returned'} · ${parts.join(', ')}`
    } else {
      details = `Opening empties · ${parts.join(', ')}`
    }
    if (b.note) details += ` — ${b.note}`

    return {
      bill: b, date: shortDate(b.created_at), details, sold, returned, surrendered,
      billAmount, received, balance,
    }
  })
}

export interface StatementAgency { name: string; phone: string | null; address: string | null }

const TH = 'padding:7px 8px;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.4px;color:#8B7E6E'
const TD = 'padding:8px;font-size:12px;vertical-align:top'

export function monthlyStatementHtml(
  r: CustomerMonth,
  productNames: Map<number, string>,
  monthTitle: string,
  openingLabel: string,
  agency: StatementAgency | null,
): string {
  const ledger = statementLedger(r, productNames)
  const due = (n: number) => (n < 0 ? `${formatCurrency(-n)} advance` : formatCurrency(n))

  const cylRows = r.products
    .map(
      (p) => `<tr style="border-top:1px solid #EFE8DC">
      <td style="${TD};font-weight:700">${esc(p.name)}</td>
      <td style="${TD};text-align:right;color:#6B5E50">${p.openingOutstanding}</td>
      <td style="${TD};text-align:right;color:#C24B1A;font-weight:700">+ ${p.sold}</td>
      <td style="${TD};text-align:right;color:#1D7A4A;font-weight:700">− ${p.emptiesReceived}</td>
      ${r.products.some((x) => x.surrendered) ? `<td style="${TD};text-align:right;color:#6B5E50">${p.surrendered ? `− ${p.surrendered}` : '—'}</td>` : ''}
      <td style="${TD};text-align:right;font-weight:800">${p.closingOutstanding}</td>
    </tr>`,
    )
    .join('')
  const hasSurrender = r.products.some((x) => x.surrendered)

  const methods = (['cash', 'upi', 'vitran', 'other'] as const)
    .filter((m) => r.paymentsByMethod[m] > 0)
    .map((m) => `${m === 'other' ? 'Unspecified' : METHOD[m]} ${formatCurrency(r.paymentsByMethod[m])}`)
    .join(' · ')

  const calc = (label: string, sub: string, value: string, color = '#1F1813') =>
    `<tr><td style="padding:6px 0;font-size:13px;color:#1F1813">${label}${sub ? `<div style="font-size:11px;color:#8B7E6E">${sub}</div>` : ''}</td>
     <td style="padding:6px 0;font-size:13px;font-weight:700;text-align:right;color:${color};white-space:nowrap">${value}</td></tr>`

  const ledgerRows = ledger
    .map(
      (l, i) => `<tr style="background:${i % 2 ? '#fff' : '#FAFAF7'}">
      <td style="${TD};color:#6B5E50;white-space:nowrap">${esc(l.date)}</td>
      <td style="${TD}">${esc(l.details)}<div style="font-size:10px;color:#B0A898">${esc(l.bill.bill_number)}</div></td>
      <td style="${TD};text-align:center;color:#C24B1A;font-weight:700">${l.sold || ''}</td>
      <td style="${TD};text-align:center;color:#1D7A4A;font-weight:700">${l.returned || ''}${l.surrendered ? `<div style="font-size:10px;color:#8B7E6E">${l.surrendered} surr.</div>` : ''}</td>
      <td style="${TD};text-align:right">${l.billAmount ? formatCurrency(l.billAmount) : ''}</td>
      <td style="${TD};text-align:right;color:#1D7A4A">${l.received ? formatCurrency(l.received) : ''}</td>
      <td style="${TD};text-align:right;font-weight:700">${formatCurrency(l.balance)}</td>
    </tr>`,
    )
    .join('')

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.customer.name)} — ${esc(monthTitle)}</title>
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:-apple-system,'Segoe UI',system-ui,sans-serif;max-width:640px;margin:0 auto;padding:28px 22px;color:#1F1813;background:#fff}table{width:100%;border-collapse:collapse}h2{font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:0.6px;color:#8B7E6E;margin:22px 0 8px}@media print{body{padding:14px}@page{margin:12mm 10mm}}@media (max-width:520px){body{padding:16px 8px}th,td{padding:6px 3px!important;font-size:10.5px!important}th{font-size:8.5px!important;letter-spacing:0!important}.cards>div{padding:8px!important}}</style>
</head><body>
<div style="text-align:center;padding-bottom:14px;border-bottom:2px solid #1F1813">
  <div style="font-size:19px;font-weight:800">${esc(agency?.name || 'Statement')}</div>
  ${agency?.phone ? `<div style="font-size:12px;color:#6B5E50;margin-top:3px">${esc(agency.phone)}</div>` : ''}
  ${agency?.address ? `<div style="font-size:12px;color:#6B5E50;margin-top:2px">${esc(agency.address)}</div>` : ''}
</div>

<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-top:16px">
  <div>
    <div style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#8B7E6E">Statement · ${esc(monthTitle)}</div>
    <div style="font-size:18px;font-weight:800;margin-top:3px">${esc(r.customer.name)}</div>
    ${r.customer.phone ? `<div style="font-size:12px;color:#6B5E50;margin-top:2px">${esc(r.customer.phone)}</div>` : ''}
    ${r.customer.address ? `<div style="font-size:12px;color:#6B5E50;margin-top:2px">${esc(r.customer.address)}</div>` : ''}
  </div>
  <div style="text-align:right">
    <div style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#8B7E6E">Due at month end</div>
    <div style="font-size:26px;font-weight:800;color:${r.closingDue > 0 ? '#E4571B' : '#1D7A4A'};line-height:1.15">${due(r.closingDue)}</div>
  </div>
</div>

<div class="cards" style="display:flex;gap:8px;margin-top:16px">
  <div style="flex:1;border:1px solid #E0D8CC;border-radius:12px;padding:10px 12px;background:#FAFAF7"><div style="font-size:9.5px;font-weight:800;text-transform:uppercase;color:#8B7E6E">Cylinders sold</div><div style="font-size:22px;font-weight:800;color:#C24B1A">${r.cylindersSold}</div></div>
  <div style="flex:1;border:1px solid #E0D8CC;border-radius:12px;padding:10px 12px;background:#FAFAF7"><div style="font-size:9.5px;font-weight:800;text-transform:uppercase;color:#8B7E6E">Empties returned</div><div style="font-size:22px;font-weight:800;color:#1D7A4A">${r.emptiesReceived}</div></div>
  <div style="flex:1;border:1px solid #E0D8CC;border-radius:12px;padding:10px 12px;background:#FAFAF7"><div style="font-size:9.5px;font-weight:800;text-transform:uppercase;color:#8B7E6E">Empties pending</div><div style="font-size:22px;font-weight:800">${r.closingEmpties}</div></div>
</div>

${r.products.length ? `<h2>Cylinders</h2>
<table>
  <tr><th style="${TH};text-align:left">Product</th><th style="${TH};text-align:right">Pending at start</th><th style="${TH};text-align:right">Sold</th><th style="${TH};text-align:right">Returned</th>${hasSurrender ? `<th style="${TH};text-align:right">Surrendered</th>` : ''}<th style="${TH};text-align:right">Pending at end</th></tr>
  ${cylRows}
</table>` : ''}

<h2>How the due is calculated</h2>
<table style="border:1px solid #E0D8CC;border-radius:12px;padding:6px 14px;display:table;border-collapse:separate">
  ${calc('Previous due', `Balance till ${esc(openingLabel)}`, due(r.openingDue))}
  ${calc('+ Sales this month', `${r.saleCount} bill${r.saleCount === 1 ? '' : 's'} · ${r.cylindersSold} cylinders`, `+ ${formatCurrency(r.billed)}`, '#C24B1A')}
  ${calc('− Paid at delivery', 'Sales paid on the spot', `− ${formatCurrency(r.paidOnSpot)}`, '#1D7A4A')}
  ${calc('− Payments received', methods, `− ${formatCurrency(r.paymentsReceived)}`, '#1D7A4A')}
  <tr><td colspan="2" style="border-top:2px solid #1F1813;padding:0"></td></tr>
  ${calc('<b>= Due at month end</b>', '', due(r.closingDue), r.closingDue > 0 ? '#E4571B' : '#1D7A4A')}
</table>

<h2>Day by day</h2>
<table>
  <tr style="border-bottom:2px solid #E0D8CC"><th style="${TH};text-align:left">Date</th><th style="${TH};text-align:left">Details</th><th style="${TH}">Sold</th><th style="${TH}">Ret.</th><th style="${TH};text-align:right">Bill</th><th style="${TH};text-align:right">Paid</th><th style="${TH};text-align:right">Due</th></tr>
  <tr style="background:#F4EFE6"><td style="${TD}" colspan="6"><b>Previous due</b> (till ${esc(openingLabel)})</td><td style="${TD};text-align:right;font-weight:700">${formatCurrency(r.openingDue)}</td></tr>
  ${ledgerRows || `<tr><td colspan="7" style="${TD};color:#8B7E6E;text-align:center">No bills this month</td></tr>`}
  <tr style="border-top:2px solid #1F1813">
    <td style="${TD};font-weight:800" colspan="2">Total</td>
    <td style="${TD};text-align:center;font-weight:800;color:#C24B1A">${r.cylindersSold}</td>
    <td style="${TD};text-align:center;font-weight:800;color:#1D7A4A">${r.emptiesReceived}</td>
    <td style="${TD};text-align:right;font-weight:800">${formatCurrency(r.billed)}</td>
    <td style="${TD};text-align:right;font-weight:800;color:#1D7A4A">${formatCurrency(r.collected)}</td>
    <td style="${TD};text-align:right;font-weight:800">${formatCurrency(r.closingDue)}</td>
  </tr>
</table>

<div style="margin-top:22px;padding-top:12px;border-top:1px solid #E0D8CC;text-align:center;font-size:10.5px;color:#B0A898">
  Generated ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
</div>
</body></html>`
}
