import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Loading } from './components/ui'
import Layout from './components/Layout'
import AccountDetails from './pages/account/AccountDetails'
import AccountLayout from './pages/account/AccountLayout'
import AccountOrders from './pages/account/AccountOrders'
import AccountTrack from './pages/account/AccountTrack'
import AccountWishlist from './pages/account/AccountWishlist'
import AccountSignIn, { ConfirmEmail, ForgotPassword, ResetPassword } from './pages/AccountSignIn'
import { CustomerBill } from './pages/Bill'
import Checkout from './pages/Checkout'
import Contact from './pages/Contact'
import Home from './pages/Home'
import NotFound from './pages/NotFound'
import Order from './pages/Order'
import Policy from './pages/Policy'
import Product from './pages/Product'
import Shop from './pages/Shop'
import Track from './pages/Track'

// The admin area is its own chunk: shoppers never download it
const AdminApp = lazy(() => import('./admin/AdminApp'))

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="shop" element={<Shop />} />
        <Route path="product/:slug" element={<Product />} />
        <Route path="checkout" element={<Checkout />} />
        <Route path="order/:token" element={<Order />} />
        <Route path="track" element={<Track />} />
        <Route path="account" element={<AccountLayout />}>
          <Route index element={<Navigate to="/account/orders" replace />} />
          <Route path="orders" element={<AccountOrders />} />
          <Route path="track" element={<AccountTrack />} />
          <Route path="wishlist" element={<AccountWishlist />} />
          <Route path="details" element={<AccountDetails />} />
        </Route>
        <Route path="account/login" element={<AccountSignIn mode="login" />} />
        <Route path="account/register" element={<AccountSignIn mode="register" />} />
        <Route path="contact" element={<Contact />} />
        <Route path="shipping-policy" element={<Policy kind="shipping" />} />
        <Route path="return-policy" element={<Policy kind="return" />} />
        <Route path="privacy-policy" element={<Policy kind="privacy" />} />
        <Route path="terms" element={<Policy kind="terms" />} />
        <Route path="account/forgot" element={<ForgotPassword />} />
        <Route path="account/reset" element={<ResetPassword />} />
        <Route path="account/confirm" element={<ConfirmEmail />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="order/:token/bill" element={<CustomerBill />} />
      <Route path="admin/*" element={<Suspense fallback={<Loading />}><AdminApp /></Suspense>} />
    </Routes>
  )
}
