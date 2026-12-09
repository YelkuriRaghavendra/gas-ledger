import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { ProtectedRoute } from './components/ProtectedRoute'
import { OwnerRoute } from './components/OwnerRoute'
import { ModeGate } from './mode/ModeGate'
import { BottomNav } from './components/BottomNav'
import { DomesticNav } from './components/DomesticNav'
import { ConnectionBanner } from './components/ConnectionBanner'
import { Login } from './pages/Login'
import { Account } from './pages/Account'
import { Home } from './pages/Home'
import { Customers } from './pages/Customers'
import { Chats } from './pages/Chats'
import { ChatThread } from './pages/ChatThread'
import { AddCustomer } from './pages/AddCustomer'
import { CustomerDetail } from './pages/CustomerDetail'
import { NewSale } from './pages/NewSale'
import { LogReturn } from './pages/LogReturn'
import { RecordPayment } from './pages/RecordPayment'
import { ActivityFeed } from './pages/ActivityFeed'
import { BusinessDetails } from './pages/BusinessDetails'
import { Purchases } from './pages/Purchases'
import { Reports } from './pages/Reports'
import { Staff } from './pages/Staff'
import { WhatsAppSettings } from './pages/WhatsAppSettings'
import { StaffEdit } from './pages/StaffEdit'
import { RecordPurchase } from './pages/RecordPurchase'
import { AllStock } from './pages/AllStock'
import { SetCurrentStock } from './pages/SetCurrentStock'
import { DomesticHome } from './pages/domestic/DomesticHome'
import { DomesticNewBill } from './pages/domestic/DomesticNewBill'
import { DomesticSetStock } from './pages/domestic/DomesticSetStock'
import { DomesticRecordPurchase } from './pages/domestic/DomesticRecordPurchase'
import { DomesticCombos } from './pages/domestic/DomesticCombos'
import { DomesticPendingDeliveries } from './pages/domestic/DomesticPendingDeliveries'
import { DomesticLogReturn } from './pages/domestic/DomesticLogReturn'

export default function App() {
  const location = useLocation()
  const isDomestic = location.pathname.startsWith('/domestic')
  const hideNav = location.pathname === '/login' || location.pathname.startsWith('/commercial/chats/')

  return (
    <div className="min-h-screen bg-[#E7E0D6] md:px-6">
      <div className="min-h-screen bg-cream pb-16 md:mx-auto md:max-w-[430px] md:shadow-[0_0_48px_rgba(31,24,19,0.18)]">
        <ConnectionBanner />
        <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<ModeGate />}>
            {/* Commercial (all under /commercial, mirroring /domestic) */}
            <Route path="/" element={<Navigate to="/commercial" replace />} />
            <Route path="/commercial" element={<Home />} />
            <Route path="/commercial/customers" element={<Customers />} />
            <Route path="/commercial/customers/new" element={<AddCustomer />} />
            <Route path="/commercial/customers/:id" element={<CustomerDetail />} />
            <Route path="/commercial/chats" element={<Chats />} />
            <Route path="/commercial/chats/:phone" element={<ChatThread />} />
            <Route path="/commercial/sale" element={<NewSale />} />
            <Route path="/commercial/customers/:id/sale" element={<NewSale />} />
            <Route path="/commercial/customers/:id/sale/:billId/edit" element={<NewSale />} />
            <Route path="/commercial/return" element={<LogReturn />} />
            <Route path="/commercial/customers/:id/return" element={<LogReturn />} />
            <Route path="/commercial/customers/:id/return/:billId/edit" element={<LogReturn />} />
            <Route path="/commercial/payment" element={<RecordPayment />} />
            <Route path="/commercial/customers/:id/payment" element={<RecordPayment />} />
            <Route path="/commercial/customers/:id/payment/:billId/edit" element={<RecordPayment />} />
            <Route path="/commercial/activity" element={<ActivityFeed />} />
            <Route path="/account/business" element={<BusinessDetails />} />
            <Route path="/commercial/purchases" element={<Purchases />} />
            <Route path="/commercial/purchases/new" element={<RecordPurchase />} />
            <Route path="/commercial/purchases/:billId/edit" element={<RecordPurchase />} />
            <Route path="/commercial/godown" element={<AllStock />} />
            <Route path="/commercial/godown/set-stock" element={<SetCurrentStock />} />

            <Route path="/account" element={<Account />} />
            {/* Staff see only the Customers tab; Profit stays owner-only inside the page. */}
            <Route path="/commercial/reports" element={<Reports />} />
            <Route element={<OwnerRoute />}>
              <Route path="/account/staff" element={<Staff />} />
              <Route path="/account/whatsapp" element={<WhatsAppSettings />} />
              <Route path="/account/staff/new" element={<StaffEdit />} />
              <Route path="/account/staff/:id" element={<StaffEdit />} />
            </Route>

            {/* Domestic */}
            <Route path="/domestic" element={<DomesticHome />} />
            <Route path="/domestic/bill" element={<DomesticNewBill />} />
            <Route path="/domestic/bill/:billId/edit" element={<DomesticNewBill />} />
            <Route path="/domestic/stock" element={<AllStock />} />
            <Route path="/domestic/stock/set-stock" element={<DomesticSetStock />} />
            <Route path="/domestic/purchases" element={<Purchases segment="domestic" />} />
            <Route path="/domestic/purchases/new" element={<DomesticRecordPurchase />} />
            <Route path="/domestic/purchases/:billId/edit" element={<DomesticRecordPurchase />} />
            <Route path="/domestic/return" element={<DomesticLogReturn />} />
            <Route path="/domestic/activity" element={<ActivityFeed segment="domestic" />} />
            <Route path="/domestic/history" element={<Navigate to="/domestic/activity" replace />} />
            <Route path="/domestic/pending-deliveries" element={<DomesticPendingDeliveries />} />
            <Route path="/domestic/combos" element={<DomesticCombos />} />
          </Route>
        </Route>
        </Routes>
      </div>
      {!hideNav && (isDomestic ? <DomesticNav /> : <BottomNav />)}
    </div>
  )
}
