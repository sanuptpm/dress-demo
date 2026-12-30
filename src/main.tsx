import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import '@fontsource-variable/inter'
import '@fontsource-variable/fraunces'
import './index.css'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { AdminAuthProvider } from './context/AdminAuth'
import { CartProvider } from './context/CartContext'
import { CustomerAuthProvider } from './context/CustomerAuth'
import { DepartmentsProvider } from './context/Departments'
import { WishlistProvider } from './context/Wishlist'
import { StoreProvider } from './context/StoreContext'
import { startDemo } from './mock'
import DemoBar from './demo/DemoBar'

startDemo()   // no backend: the demo API answers in the browser

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
    <HashRouter>
      <StoreProvider>
        <DepartmentsProvider>
        <CartProvider>
          <CustomerAuthProvider>
            <WishlistProvider>
              <AdminAuthProvider>
                <App />
                <DemoBar />
              </AdminAuthProvider>
            </WishlistProvider>
          </CustomerAuthProvider>
        </CartProvider>
        </DepartmentsProvider>
      </StoreProvider>
    </HashRouter>
    </ErrorBoundary>
  </StrictMode>,
)
