/** The demo's tables, generated from backend/app/models.py (datetimes are ISO strings in UTC). */

export interface Banner {
  id: number
  image: string
  title: string
  subtitle: string
  button_label: string
  link: string
  position: number
  is_active: boolean
  created_at: string
}

export interface ContactMessage {
  id: number
  name: string
  email: string
  phone: string
  order_number: string
  message: string
  is_read: boolean
  created_at: string
}

export interface Customer {
  id: number
  email: string
  password: string
  name: string
  phone: string
  address1: string
  address2: string
  city: string
  state: string
  pincode: string
  email_verified: boolean
  created_at: string
}

export interface Owner {
  id: number
  email: string
  password: string
  name: string
  role: string
  is_active: boolean
  email_verified: boolean
  created_at: string
}

export interface Product {
  id: number
  name: string
  slug: string
  department: string
  category: string
  description: string
  fabric: string
  care: string
  price: number
  mrp: number | null
  hsn: string
  gst_rate: number
  supplier: string
  images: string[]
  is_active: boolean
  featured: boolean
  created_at: string
}

export interface Purchase {
  id: number
  supplier: string
  bill_number: string
  bill_date: string
  note: string
  total: number
  created_at: string
}

export interface StoreSettings {
  id: number
  store_name: string
  tagline: string
  announcement: string
  email: string
  phone: string
  whatsapp: string
  instagram: string
  address: string
  hours: string
  shipping_fee: number
  free_shipping_over: number
  legal_name: string
  gstin: string
  state: string
  upi_id: string
  shipping_policy: string
  return_policy: string
  privacy_policy: string
  terms: string
}

export interface Order {
  id: number
  customer_id: number | null
  number: string
  token: string
  status: string
  channel: string
  payment_method: string
  payment_ref: string
  sold_by_id: number | null
  sold_by: string
  discount: number
  name: string
  email: string
  phone: string
  address1: string
  address2: string
  city: string
  state: string
  pincode: string
  note: string
  subtotal: number
  shipping_fee: number
  total: number
  razorpay_order_id: string | null
  razorpay_payment_id: string | null
  refund_id: string | null
  courier: string
  tracking_number: string
  admin_note: string
  created_at: string
  reserved_until: string | null
  paid_at: string | null
  shipped_at: string | null
  delivered_at: string | null
  cancelled_at: string | null
}

export interface Variant {
  id: number
  product_id: number
  size: string
  stock_qty: number
  barcode: string | null
  cost_price: number
  price: number | null
  position: number
  is_active: boolean
}

export interface WishlistItem {
  id: number
  customer_id: number
  product_id: number
  created_at: string
}

export interface OrderItem {
  id: number
  order_id: number
  product_id: number | null
  variant_id: number | null
  name: string
  size: string
  image: string
  unit_price: number
  qty: number
  hsn: string
  gst_rate: number | null
  unit_cost: number
}

export interface PurchaseItem {
  id: number
  purchase_id: number
  variant_id: number | null
  name: string
  size: string
  qty: number
  unit_cost: number
}

/** One line of a return request, as the real model stores it */
export interface ReturnItem { order_item_id: number; name: string; size: string; qty: number }

export interface ReturnRequest {
  id: number
  order_id: number
  items: ReturnItem[]
  reason: string
  description: string
  status: string
  admin_note: string
  created_at: string
  decided_at: string | null
}

export interface StockMovement {
  id: number
  variant_id: number
  change: number
  stock_after: number
  reason: string
  note: string
  order_id: number | null
  created_at: string
}

export interface Tables {
  banners: Banner[]
  contact_messages: ContactMessage[]
  customers: Customer[]
  owners: Owner[]
  products: Product[]
  purchases: Purchase[]
  store_settings: StoreSettings[]
  orders: Order[]
  variants: Variant[]
  wishlist_items: WishlistItem[]
  order_items: OrderItem[]
  purchase_items: PurchaseItem[]
  return_requests: ReturnRequest[]
  stock_movements: StockMovement[]
}
