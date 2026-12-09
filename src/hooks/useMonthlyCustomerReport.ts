import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { buildMonthlyReport, istMonthBounds, type ReportBill, type ReportCustomer } from '../utils/monthlyReport'

const PAGE = 1000

// PostgREST caps a response at 1000 rows, so page through the bills.
async function loadBillsBefore(end: string): Promise<ReportBill[]> {
  const out: ReportBill[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('bills')
      .select('*, bill_lines(*)')
      .not('customer_id', 'is', null)
      .lt('created_at', end)
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) throw error
    out.push(...((data ?? []) as ReportBill[]))
    if (!data || data.length < PAGE) return out
  }
}

/**
 * Every commercial customer's figures for one month. Bills are read from the
 * beginning of time up to the month's end, because the opening due and the
 * opening empties are running balances of everything before the month.
 */
export function useMonthlyCustomerReport(year: number, month: number) {
  const [customers, setCustomers] = useState<ReportCustomer[]>([])
  const [bills, setBills] = useState<ReportBill[]>([])
  const [productNames, setProductNames] = useState<Map<number, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { start, end } = useMemo(() => istMonthBounds(year, month), [year, month])

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const [custRes, prodRes, billRows] = await Promise.all([
        supabase.from('customers').select('id, name, phone, address').order('name', { ascending: true }),
        supabase.from('products').select('id, name'),
        loadBillsBefore(end),
      ])
      if (custRes.error) throw custRes.error
      if (prodRes.error) throw prodRes.error
      setCustomers((custRes.data ?? []) as ReportCustomer[])
      setProductNames(new Map((prodRes.data ?? []).map((p) => [p.id as number, p.name as string])))
      setBills(billRows)
      setError(null)
    } catch (e: any) {
      setError(e.message ?? 'Could not load the report')
      setBills([])
    }
    setLoading(false)
  }, [end])

  useEffect(() => {
    refresh()
  }, [refresh])

  const rows = useMemo(
    () => buildMonthlyReport(customers, bills, productNames, start, end),
    [customers, bills, productNames, start, end],
  )

  return { rows, productNames, loading, error, refresh }
}
