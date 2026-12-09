import type { Bill, BillLine, PaymentMethod } from '../types/db'

export interface ReportBill extends Bill {
  bill_lines: BillLine[]
}

export interface ReportCustomer {
  id: number
  name: string
  phone: string | null
  address: string | null
}

/** One product's movement for one customer inside the month. */
export interface ProductMonth {
  productId: number
  name: string
  /** Full cylinders delivered on sale bills. */
  sold: number
  /** Empties taken back: swapped on sale bills plus non-surrender returns. */
  emptiesReceived: number
  /** Cylinders surrendered (given up for good) this month. */
  surrendered: number
  /** Empties the customer held at the start / end of the month (negative: agency owes them). */
  openingOutstanding: number
  closingOutstanding: number
}

export interface CustomerMonth {
  customer: ReportCustomer
  /** Amount due carried in from before the month. */
  openingDue: number
  /** Everything billed on sale bills this month, paid or not. */
  billed: number
  /** Sale bills settled on the spot. */
  paidOnSpot: number
  /** Sale bills left on credit. */
  credit: number
  /** Standalone payments received this month. */
  paymentsReceived: number
  paymentsByMethod: Record<PaymentMethod | 'other', number>
  /** Money actually taken in this month: spot sales plus payments. */
  collected: number
  closingDue: number
  saleCount: number
  returnCount: number
  paymentCount: number
  cylindersSold: number
  emptiesReceived: number
  openingEmpties: number
  closingEmpties: number
  products: ProductMonth[]
  /** The month's bills, oldest first. */
  bills: ReportBill[]
  lastActivity: string | null
}

export interface MonthTotals {
  customers: number
  activeCustomers: number
  billed: number
  paidOnSpot: number
  credit: number
  paymentsReceived: number
  collected: number
  openingDue: number
  closingDue: number
  cylindersSold: number
  emptiesReceived: number
  closingEmpties: number
  saleCount: number
  returnCount: number
  paymentCount: number
}

/**
 * Instant bounds of a calendar month in IST, half-open [start, end). The rest
 * of the app buckets months by Asia/Kolkata, so this does too.
 */
export function istMonthBounds(year: number, month: number) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  return {
    start: new Date(`${year}-${pad(month)}-01T00:00:00+05:30`).toISOString(),
    end: new Date(`${nextYear}-${pad(nextMonth)}-01T00:00:00+05:30`).toISOString(),
  }
}

const emptyMethods = (): Record<PaymentMethod | 'other', number> => ({ cash: 0, upi: 0, vitran: 0, other: 0 })

/**
 * Builds one row per customer for the month. `bills` must hold every bill up
 * to `end` (not just the month), because opening due and opening empties are
 * the running balance of everything before `start`. The balance rules mirror
 * the customer_balances and customer_product_balances views:
 *   due     = unpaid sales − payments
 *   empties = sold (non-surrender) + opening − (sale empties + returns), both non-surrender
 */
export function buildMonthlyReport(
  customers: ReportCustomer[],
  bills: ReportBill[],
  productNames: Map<number, string>,
  start: string,
  end: string,
): CustomerMonth[] {
  const startMs = new Date(start).getTime()
  const endMs = new Date(end).getTime()

  const rows = new Map<number, CustomerMonth>()
  const productRows = new Map<number, Map<number, ProductMonth>>()

  const rowFor = (c: ReportCustomer): CustomerMonth => {
    let r = rows.get(c.id)
    if (!r) {
      r = {
        customer: c,
        openingDue: 0, billed: 0, paidOnSpot: 0, credit: 0, paymentsReceived: 0,
        paymentsByMethod: emptyMethods(), collected: 0, closingDue: 0,
        saleCount: 0, returnCount: 0, paymentCount: 0,
        cylindersSold: 0, emptiesReceived: 0, openingEmpties: 0, closingEmpties: 0,
        products: [], bills: [], lastActivity: null,
      }
      rows.set(c.id, r)
      productRows.set(c.id, new Map())
    }
    return r
  }
  const productFor = (customerId: number, productId: number): ProductMonth => {
    const m = productRows.get(customerId)!
    let p = m.get(productId)
    if (!p) {
      p = {
        productId, name: productNames.get(productId) ?? `Product ${productId}`,
        sold: 0, emptiesReceived: 0, surrendered: 0, openingOutstanding: 0, closingOutstanding: 0,
      }
      m.set(productId, p)
    }
    return p
  }

  for (const c of customers) rowFor(c)

  const sorted = [...bills].sort((a, b) => a.created_at.localeCompare(b.created_at))
  for (const b of sorted) {
    if (b.customer_id == null) continue
    const r = rows.get(b.customer_id)
    if (!r) continue
    const ms = new Date(b.created_at).getTime()
    if (ms >= endMs) continue
    const inMonth = ms >= startMs

    // Money
    let dueDelta = 0
    if (b.type === 'sale' && !b.paid) dueDelta = b.total_amount
    else if (b.type === 'payment') dueDelta = -b.total_amount
    if (!inMonth) r.openingDue += dueDelta
    r.closingDue += dueDelta

    // Empties, per product
    for (const l of b.bill_lines ?? []) {
      let delta = 0
      if (b.type === 'opening') delta = l.qty
      else if (b.type === 'sale' && !b.surrender) delta = l.qty - l.empties
      else if (b.type === 'return' && !b.surrender) delta = -l.qty
      const p = productFor(b.customer_id, l.product_id)
      if (!inMonth) p.openingOutstanding += delta
      p.closingOutstanding += delta
      if (inMonth) {
        if (b.type === 'sale') {
          p.sold += l.qty
          if (!b.surrender) p.emptiesReceived += l.empties
        } else if (b.type === 'return') {
          if (b.surrender) p.surrendered += l.qty
          else p.emptiesReceived += l.qty
        }
      }
    }

    if (!inMonth) continue
    r.bills.push(b)
    r.lastActivity = b.created_at
    if (b.type === 'sale') {
      r.saleCount += 1
      r.billed += b.total_amount
      if (b.paid) r.paidOnSpot += b.total_amount
      else r.credit += b.total_amount
    } else if (b.type === 'return') {
      r.returnCount += 1
    } else if (b.type === 'payment') {
      r.paymentCount += 1
      r.paymentsReceived += b.total_amount
      r.paymentsByMethod[b.method ?? 'other'] += b.total_amount
    }
  }

  for (const r of rows.values()) {
    r.collected = r.paidOnSpot + r.paymentsReceived
    r.products = [...productRows.get(r.customer.id)!.values()]
      .filter((p) => p.sold || p.emptiesReceived || p.surrendered || p.openingOutstanding || p.closingOutstanding)
      .sort((a, b) => a.name.localeCompare(b.name))
    for (const p of r.products) {
      r.cylindersSold += p.sold
      r.emptiesReceived += p.emptiesReceived
      r.openingEmpties += p.openingOutstanding
      r.closingEmpties += p.closingOutstanding
    }
  }

  return [...rows.values()]
}

export function isActive(r: CustomerMonth) {
  return r.bills.length > 0
}

export function monthTotals(rows: CustomerMonth[]): MonthTotals {
  const t: MonthTotals = {
    customers: rows.length, activeCustomers: 0,
    billed: 0, paidOnSpot: 0, credit: 0, paymentsReceived: 0, collected: 0,
    openingDue: 0, closingDue: 0, cylindersSold: 0, emptiesReceived: 0, closingEmpties: 0,
    saleCount: 0, returnCount: 0, paymentCount: 0,
  }
  for (const r of rows) {
    if (isActive(r)) t.activeCustomers += 1
    t.billed += r.billed
    t.paidOnSpot += r.paidOnSpot
    t.credit += r.credit
    t.paymentsReceived += r.paymentsReceived
    t.collected += r.collected
    t.openingDue += r.openingDue
    t.closingDue += r.closingDue
    t.cylindersSold += r.cylindersSold
    t.emptiesReceived += r.emptiesReceived
    t.closingEmpties += r.closingEmpties
    t.saleCount += r.saleCount
    t.returnCount += r.returnCount
    t.paymentCount += r.paymentCount
  }
  return t
}

function csvCell(v: string | number) {
  // Text cells come from user-entered names and addresses: neutralise a
  // leading formula character so a spreadsheet does not evaluate it.
  const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** One row per customer, every figure on the screen, for a spreadsheet. */
export function monthlyReportCsv(rows: CustomerMonth[], profit: Map<number, number> | null): string {
  const header = [
    'Customer', 'Phone', 'Address', 'Opening due', 'Sales', 'Billed', 'Paid on spot', 'Credit',
    'Payments', 'Cash', 'UPI', 'Vitran', 'Collected', 'Closing due', 'Cylinders sold',
    'Empties received', 'Returns', 'Opening empties', 'Closing empties', 'Products',
    ...(profit ? ['Profit (ex-GST)'] : []),
  ]
  const lines = rows.map((r) => [
    r.customer.name, r.customer.phone ?? '', r.customer.address ?? '',
    r.openingDue, r.saleCount, r.billed, r.paidOnSpot, r.credit,
    r.paymentsReceived, r.paymentsByMethod.cash, r.paymentsByMethod.upi, r.paymentsByMethod.vitran,
    r.collected, r.closingDue, r.cylindersSold, r.emptiesReceived, r.returnCount,
    r.openingEmpties, r.closingEmpties,
    r.products.map((p) => `${p.name}: ${p.sold} sold / ${p.emptiesReceived} empties / ${p.closingOutstanding} held`).join('; '),
    ...(profit ? [Math.round(profit.get(r.customer.id) ?? 0)] : []),
  ].map(csvCell).join(','))
  return [header.join(','), ...lines].join('\n')
}
