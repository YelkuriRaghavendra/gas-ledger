import { describe, expect, it } from 'vitest'
import { statementLedger, monthlyStatementHtml } from './monthlyStatement'
import { buildMonthlyReport, istMonthBounds, monthTotals, monthlyReportCsv, type ReportBill } from './monthlyReport'

let nextId = 1
function bill(p: Partial<ReportBill> & Pick<ReportBill, 'type' | 'created_at'>): ReportBill {
  const id = nextId++
  return {
    id, bill_number: `B${id}`, customer_id: 1, total_amount: 0, paid: false, method: null, note: null,
    surrender: false, created_by: null, updated_at: p.created_at, updated_by: null, bill_lines: [], ...p,
  }
}
function line(product_id: number, qty: number, empties = 0, amount = 0) {
  return { id: nextId++, bill_id: 0, product_id, qty, empties, amount, delivered: true,
    created_by: null, created_at: '', updated_at: '', updated_by: null }
}

const customers = [{ id: 1, name: 'Hotel A', phone: null, address: null }, { id: 2, name: 'Idle', phone: null, address: null }]
const names = new Map([[10, '19 kg'], [11, '5 kg']])
const { start, end } = istMonthBounds(2026, 11)

describe('istMonthBounds', () => {
  it('starts the month at IST midnight', () => {
    expect(start).toBe('2026-10-31T18:30:00.000Z')
    expect(end).toBe('2026-11-30T18:30:00.000Z')
  })
})

describe('buildMonthlyReport', () => {
  const bills = [
    bill({ type: 'opening', created_at: '2026-01-01T00:00:00Z', bill_lines: [line(10, 3)] }),
    bill({ type: 'sale', created_at: '2026-10-10T00:00:00Z', total_amount: 1000, bill_lines: [line(10, 2, 2)] }),
    bill({ type: 'payment', created_at: '2026-10-20T00:00:00Z', total_amount: 400, method: 'cash' }),
    // 31 Oct 23:00 IST is still October.
    bill({ type: 'sale', created_at: '2026-10-31T17:30:00Z', total_amount: 50, paid: true, bill_lines: [line(10, 1, 1)] }),
    bill({ type: 'sale', created_at: '2026-11-03T06:00:00Z', total_amount: 2000, bill_lines: [line(10, 4, 2), line(11, 1, 0)] }),
    bill({ type: 'sale', created_at: '2026-11-05T06:00:00Z', total_amount: 500, paid: true, bill_lines: [line(10, 1, 1)] }),
    bill({ type: 'payment', created_at: '2026-11-08T06:00:00Z', total_amount: 900, method: 'upi' }),
    bill({ type: 'return', created_at: '2026-11-09T06:00:00Z', bill_lines: [line(10, 2)] }),
    bill({ type: 'return', created_at: '2026-11-10T06:00:00Z', surrender: true, bill_lines: [line(11, 1)] }),
    bill({ type: 'sale', created_at: '2026-12-01T06:00:00Z', total_amount: 9999, bill_lines: [line(10, 9)] }),
  ]
  const [a, idle] = buildMonthlyReport(customers, bills, names, start, end)

  it('carries in opening due and empties from before the month', () => {
    expect(a.openingDue).toBe(600)
    expect(a.openingEmpties).toBe(3)
  })

  it('splits the month into billed, spot, credit and payments', () => {
    expect(a.billed).toBe(2500)
    expect(a.paidOnSpot).toBe(500)
    expect(a.credit).toBe(2000)
    expect(a.paymentsReceived).toBe(900)
    expect(a.paymentsByMethod.upi).toBe(900)
    expect(a.collected).toBe(1400)
    expect(a.closingDue).toBe(600 + 2000 - 900)
    expect([a.saleCount, a.returnCount, a.paymentCount]).toEqual([2, 2, 1])
    expect(a.bills).toHaveLength(5)
  })

  it('tracks empties per product, leaving surrenders out of empties received', () => {
    const big = a.products.find((p) => p.name === '19 kg')!
    const small = a.products.find((p) => p.name === '5 kg')!
    expect(big).toMatchObject({ sold: 5, emptiesReceived: 5, openingOutstanding: 3, closingOutstanding: 3 })
    expect(small).toMatchObject({ sold: 1, emptiesReceived: 0, surrendered: 1, closingOutstanding: 1 })
    expect(a.cylindersSold).toBe(6)
  })

  it('keeps customers with no activity, with zero figures', () => {
    expect(idle.bills).toHaveLength(0)
    expect(idle.closingDue).toBe(0)
    const t = monthTotals([a, idle])
    expect(t.activeCustomers).toBe(1)
    expect(t.customers).toBe(2)
  })

  it('exports a CSV row per customer', () => {
    const csv = monthlyReportCsv([a, idle], new Map([[1, 123.4]]))
    const rows = csv.split('\n')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toContain('Hotel A')
    expect(rows[1].endsWith(',123')).toBe(true)
  })

  it('builds a running-due ledger that ends on the closing due', () => {
    const ledger = statementLedger(a, names)
    expect(ledger.map((l) => l.balance)).toEqual([2600, 2600, 1700, 1700, 1700])
    expect(ledger.at(-1)!.balance).toBe(a.closingDue)
    expect(ledger.reduce((s, l) => s + l.sold, 0)).toBe(a.cylindersSold)
    expect(ledger.reduce((s, l) => s + l.returned, 0)).toBe(a.emptiesReceived)
    expect(ledger[3].details).toContain('Empties returned')
    expect(ledger[4]).toMatchObject({ surrendered: 1, returned: 0 })
  })

  it('renders the statement with the due calculation', () => {
    const html = monthlyStatementHtml(a, names, 'November 2026', '31 Oct 2026', null)
    expect(html).toContain('How the due is calculated')
    expect(html).toContain('Hotel A')
  })

  it('neutralises formula-looking text in the CSV', () => {
    const evil = { ...a, customer: { ...a.customer, name: '=HYPERLINK("x")' } }
    const row = monthlyReportCsv([evil], new Map()).split('\n')[1]
    expect(row.startsWith(`"'=HYPERLINK`)).toBe(true)
  })

  it('leaves the profit column out of the CSV for staff', () => {
    const [header, row] = monthlyReportCsv([a], null).split('\n')
    expect(header).not.toContain('Profit')
    expect(row.split(',').length).toBe(header.split(',').length)
  })
})
