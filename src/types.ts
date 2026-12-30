/**
 * What the API sends back, mirrored from the backend's response models (backend/app/schemas.py).
 * Money is always in paise (integers). Datetimes are ISO strings in UTC with a time zone; dates are "YYYY-MM-DD".
 * Keep these in step when a schema changes.
 */

export type Iso = string
export type Paise = number

export type Department = 'men' | 'women' | 'kids'
export type OrderStatus = 'pending' | 'paid' | 'shipped' | 'delivered' | 'cancelled' | 'expired'
export type StaffRole = 'admin' | 'billing'

// ------------------------------------------------------------------ store
export interface Store {
  store_name: string
  tagline: string
  announcement: string
  email: string
  phone: string
  whatsapp: string
  instagram: string
  address: string
  hours: string
  shipping_fee: Paise
  legal_name: string
  gstin: string
  state: string
  upi_id: string
  shipping_policy: string
  return_policy: string
  privacy_policy: string
  terms: string
  email_enabled: boolean
  currency: string
  test_mode: boolean
  razorpay_key_id: string
}

// ------------------------------------------------------------------ catalogue
export interface Size {
  id: number
  size: string
  price: Paise
  in_stock: boolean
  left: number | null
}

export interface ProductCard {
  id: number
  slug: string
  name: string
  department: Department | ''
  category: string
  price: Paise
  price_max: Paise
  mrp: Paise | null
  images: string[]
  sizes: string[]
  sold_out: boolean
}

export interface Product extends ProductCard {
  description: string
  fabric: string
  care: string
  variants: Size[]
}

export interface Category {
  name: string
  count: number
}

export interface DepartmentRow {
  key: Department
  count: number
  categories: Category[]
}

export interface Page<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

// ------------------------------------------------------------------ bag and checkout
export interface QuoteLine {
  variant_id: number
  product_id: number | null
  slug: string
  name: string
  size: string
  image: string
  unit_price: Paise
  qty: number
  available: number
  problem: string
  line_total: Paise
}

export interface Quote {
  lines: QuoteLine[]
  subtotal: Paise
  shipping: Paise
  total: Paise
  problems: string[]
}

export interface PaymentInfo {
  key_id: string
  order_id: string
  amount: Paise
  currency: string
  test_mode: boolean
}

export interface CheckoutResult {
  token: string
  number: string
  total: Paise
  payment: PaymentInfo
}

export interface PaymentProof {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

// ------------------------------------------------------------------ orders
export interface OrderItem {
  id: number
  product_id: number | null
  variant_id: number | null
  name: string
  size: string
  image: string
  unit_price: Paise
  qty: number
}

export type ReturnReason = 'defect' | 'damaged' | 'wrong_item'
export type ReturnStatus = 'open' | 'approved' | 'rejected'

export interface ReturnItem {
  order_item_id: number
  name: string
  size: string
  qty: number
}

export interface ReturnRequest {
  reason: ReturnReason
  description: string
  items: ReturnItem[]
  status: ReturnStatus
  admin_note: string
  created_at: Iso
  decided_at: Iso | null
}

export interface Order {
  token: string
  number: string
  status: OrderStatus
  name: string
  email: string
  phone: string
  address1: string
  address2: string
  city: string
  state: string
  pincode: string
  subtotal: Paise
  discount: Paise
  shipping_fee: Paise
  total: Paise
  courier: string
  tracking_number: string
  created_at: Iso
  reserved_until: Iso | null
  paid_at: Iso | null
  shipped_at: Iso | null
  delivered_at: Iso | null
  cancelled_at: Iso | null
  can_request_return: boolean
  /** the last moment to report a problem (delivered orders) */
  return_deadline: Iso | null
  items: OrderItem[]
  return_request?: ReturnRequest | null
  /** "" when there is no return request */
  return_status: '' | ReturnStatus
}

export interface AdminOrder extends Order {
  id: number
  channel: 'online' | 'store'
  payment_method: string
  payment_ref: string
  sold_by: string
  note: string
  admin_note: string
  razorpay_order_id: string | null
  razorpay_payment_id: string | null
  refund_id: string | null
}

export interface OrderRow {
  id: number
  number: string
  status: OrderStatus
  name: string
  phone: string
  city: string
  total: Paise
  item_count: number
  created_at: Iso
  channel: 'online' | 'store'
  return_status: '' | ReturnStatus
}

export interface MyOrder {
  token: string
  number: string
  status: OrderStatus
  total: Paise
  created_at: Iso
  item_count: number
  image: string
  courier: string
  tracking_number: string
  shipped_at: Iso | null
  delivered_at: Iso | null
  can_request_return: boolean
  return_status: '' | ReturnStatus
}

// ------------------------------------------------------------------ customer accounts
export interface Account {
  id: number
  name: string
  email: string
  phone: string
  address1: string
  address2: string
  city: string
  state: string
  pincode: string
  created_at: Iso
}

export interface SignedIn {
  token: string
  customer: Account
}

export interface RegisterResult {
  token: string | null
  customer: Account | null
  confirm_sent: boolean
  email: string
}

// ------------------------------------------------------------------ staff
export interface StaffMe {
  email: string
  name: string
  role: StaffRole
}

/** Staff sign-in answers (login, session, confirm, reset, own details) */
export interface StaffSignedIn extends Partial<StaffMe> {
  token: string
  email: string
}

export interface StaffMember {
  id: number
  name: string
  email: string
  role: StaffRole
  is_active: boolean
  email_verified: boolean
  created_at: Iso
  is_me: boolean
}

export interface CustomerRow {
  id: number
  name: string
  email: string
  phone: string
  city: string
  state: string
  email_verified: boolean
  created_at: Iso
  orders: number
}

// ------------------------------------------------------------------ admin catalogue and stock
export interface AdminVariant {
  id: number
  size: string
  barcode: string | null
  cost_price: Paise
  price: Paise | null
  stock_qty: number
  is_active: boolean
}

export interface AdminProduct {
  id: number
  slug: string
  name: string
  department: Department | ''
  hsn: string
  gst_rate: number
  supplier: string
  category: string
  description: string
  fabric: string
  care: string
  price: Paise
  mrp: Paise | null
  images: string[]
  is_active: boolean
  featured: boolean
  created_at: Iso
  variants: AdminVariant[]
}

export interface StockRow {
  variant_id: number
  product_id: number
  product_name: string
  department: Department | ''
  category: string
  image: string
  size: string
  barcode: string | null
  price: Paise
  cost_price: Paise
  stock_qty: number
  is_active: boolean
}

export interface Movement {
  id: number
  product_name: string
  size: string
  change: number
  stock_after: number
  reason: string
  note: string
  order_id: number | null
  created_at: Iso
}

export interface Message {
  id: number
  name: string
  email: string
  phone: string
  order_number: string
  message: string
  is_read: boolean
  created_at: Iso
}

export interface Dashboard {
  to_ship: number
  awaiting_payment: number
  orders_30d: number
  revenue_30d: Paise
  unread_messages: number
  open_returns: number
  low_stock: StockRow[]
  recent_orders: OrderRow[]
  test_mode: boolean
}

export interface Banner {
  id: number
  image: string
  title: string
  subtitle: string
  button_label: string
  link: string
  position: number
  is_active: boolean
}

export interface CounterSale {
  id: number
  number: string
  total: Paise
  change: Paise
}

export interface PurchaseItem {
  variant_id: number | null
  name: string
  size: string
  qty: number
  unit_cost: Paise
}

export interface ProductPurchase {
  id: number
  supplier: string
  bill_number: string
  bill_date: string
  note: string
  items: PurchaseItem[]
  other_items: number
}
