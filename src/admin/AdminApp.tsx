import { Navigate, Route, Routes } from 'react-router-dom'
import { AdminBill } from '../pages/Bill'
import AdminLayout, { AdminLogin } from './AdminLayout'
import AdminSetup from './AdminSetup'
import { AdminConfirm, AdminForgot, AdminReset } from './AdminAccess'
import Banners from './Banners'
import Counter from './Counter'
import Labels from './Labels'
import ShippingLabels from './ShippingLabels'
import Users from './Users'
import TodaySales from './TodaySales'
import Reports from './Reports'
import Dashboard from './Dashboard'
import Messages from './Messages'
import OrderDetail from './OrderDetail'
import Orders from './Orders'
import ProductForm from './ProductForm'
import Products from './Products'
import Settings from './Settings'
import Stock from './Stock'

/** Everything under /admin (loaded on its own, see App.jsx). Paths are relative to /admin. */
export default function AdminApp() {
  return (
    <Routes>
      <Route path="login" element={<AdminLogin />} />
      <Route path="setup" element={<AdminSetup />} />
      <Route path="forgot" element={<AdminForgot />} />
      <Route path="reset" element={<AdminReset />} />
      <Route path="confirm" element={<AdminConfirm />} />
      <Route element={<AdminLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="counter" element={<Counter />} />
        <Route path="today" element={<TodaySales />} />
        <Route path="users" element={<Users />} />
        <Route path="staff" element={<Navigate to="/admin/users" replace />} />
        <Route path="orders" element={<Orders />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="orders/:id/bill" element={<AdminBill />} />
        <Route path="products" element={<Products />} />
        <Route path="products/purchases/*" element={<Navigate to="/admin/products" replace />} />
        <Route path="products/:id" element={<ProductForm />} />
        <Route path="stock" element={<Stock />} />
        <Route path="labels" element={<Labels />} />
        <Route path="shipping-labels" element={<ShippingLabels />} />
        <Route path="purchases/*" element={<Navigate to="/admin/products" replace />} />
        <Route path="reports" element={<Reports />} />
        <Route path="banners" element={<Banners />} />
        <Route path="messages" element={<Messages />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  )
}
