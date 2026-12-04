import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../components/common/Layout'
import { ProtectedRoute } from '../components/common/ProtectedRoute'
import { LoginPage } from '../pages/LoginPage'
import { AnalyticsLayout } from '../components/analytics/AnalyticsLayout'
import { AnalyticsPage } from '../pages/AnalyticsPage'
import { ClientAnalyticsPage } from '../pages/ClientAnalyticsPage'
import { DashboardPage } from '../pages/DashboardPage'
import { MyRequestsPage } from '../pages/MyRequestsPage'
import { CreateRequestPage } from '../pages/CreateRequestPage'
import { RequestDetailPage } from '../pages/RequestDetailPage'
import { ApprovalsPage } from '../pages/ApprovalsPage'
import { LogisticsDashboardPage } from '../pages/LogisticsDashboardPage'
import { ProductionAgingPage } from '../pages/ProductionAgingPage'
import { OneTimeRequestsPage } from '../pages/OneTimeRequestsPage'
import { ActualShipmentsPage } from '../pages/ActualShipmentsPage'
import { NormativesPage } from '../pages/NormativesPage'
import { ProductsPage } from '../pages/ProductsPage'
import { ProductDetailPage } from '../pages/ProductDetailPage'
import { ObjectsPage } from '../pages/ObjectsPage'
import { ReferencesPage } from '../pages/ReferencesPage'
import { AdminUsersPage } from '../pages/AdminUsersPage'
import { AdminDepartmentsPage } from '../pages/AdminDepartmentsPage'
import { AdminClientsPage } from '../pages/AdminClientsPage'
import { AdminParamsPage } from '../pages/AdminParamsPage'
import { BalanceHistoryPage } from '../pages/BalanceHistoryPage'
import { AdminAuditPage } from '../pages/AdminAuditPage'
import { NotFoundPage } from '../pages/NotFoundPage'

export function AppRouter() {
  return (
    <BrowserRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/analytics" element={<AnalyticsLayout />}>
              <Route index element={<AnalyticsPage />} />
              <Route path="client" element={<ClientAnalyticsPage />} />
              <Route path="client/:clientId" element={<ClientAnalyticsPage />} />
            </Route>
            <Route path="/requests/my" element={<MyRequestsPage />} />
            <Route element={<ProtectedRoute roles={['commercial', 'logistics', 'admin']} />}>
              <Route path="/requests/create" element={<CreateRequestPage />} />
            </Route>
            <Route path="/requests/:id" element={<RequestDetailPage />} />
            <Route element={<ProtectedRoute roles={['pp']} />}>
              <Route path="/approvals/pp" element={<ApprovalsPage />} />
            </Route>
            <Route element={<ProtectedRoute roles={['economist']} />}>
              <Route path="/approvals/economy" element={<ApprovalsPage />} />
            </Route>
            <Route path="/logistics/dashboard" element={<LogisticsDashboardPage />} />
            <Route path="/logistics/production-aging" element={<ProductionAgingPage />} />
            <Route path="/logistics/one-time" element={<OneTimeRequestsPage />} />
            <Route path="/actual-shipments" element={<ActualShipmentsPage />} />
            <Route path="/normatives" element={<NormativesPage />} />
            <Route path="/references/products/:code" element={<ProductDetailPage />} />
            <Route path="/references/products" element={<ProductsPage />} />
            <Route path="/references/objects" element={<ObjectsPage />} />
            <Route path="/references/clients" element={<AdminClientsPage />} />
            <Route path="/admin/clients" element={<Navigate to="/references/clients" replace />} />
            <Route path="/references/users" element={<ReferencesPage />} />
            <Route element={<ProtectedRoute roles={['logistics', 'admin']} />}>
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/departments" element={<AdminDepartmentsPage />} />
              <Route path="/admin/params" element={<AdminParamsPage />} />
              <Route path="/admin/balance-history" element={<BalanceHistoryPage />} />
            </Route>
            <Route element={<ProtectedRoute roles={['admin']} />}>
              <Route path="/admin/audit" element={<AdminAuditPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}
