/** Who a product is for. Each department has its own categories (Shirts, Dresses …). */
import type { Department, DepartmentRow, StockRow } from '../types'

export const DEPARTMENTS: { key: Department; label: string }[] = [
  { key: 'men', label: 'Men' },
  { key: 'women', label: 'Women' },
  { key: 'kids', label: 'Kids' },
]

export const departmentLabel = (key: string | null | undefined): string => DEPARTMENTS.find((d) => d.key === key)?.label || ''

/** "Men · Shirts", or whichever part is set */
export const placeLabel = (department: string | null | undefined, category?: string | null): string => [departmentLabel(department), category].filter(Boolean).join(' · ')

/** A shop link for a department and/or category */
export function shopLink(department?: string | null, category?: string | null): string {
  const p = new URLSearchParams()
  if (department) p.set('department', department)
  if (category) p.set('category', category)
  const q = p.toString()
  return q ? `/shop?${q}` : '/shop'
}

export const ADULT_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free size']
export const KIDS_SIZES = ['0-6M', '6-12M', '1-2Y', '2-3Y', '4-5Y', '6-7Y', '8-9Y', '10-11Y', '12-13Y']
export const quickSizes = (department: string | null | undefined): string[] => (department === 'kids' ? KIDS_SIZES : ADULT_SIZES)

/** Stock rows (already in department, category, product order) split into headed groups with their totals */
export interface StockGroup {
  key: string
  title: string
  department: StockRow['department']
  category: string
  rows: StockRow[]
  pieces: number
}

export function groupStock(rows: StockRow[]): StockGroup[] {
  const groups: StockGroup[] = []
  for (const r of rows) {
    const key = `${r.department}|${r.category.toLowerCase()}`
    let g = groups[groups.length - 1]
    if (!g || g.key !== key) {
      g = { key, title: placeLabel(r.department, r.category) || 'No department or category', department: r.department, category: r.category, rows: [], pieces: 0 }
      groups.push(g)
    }
    g.rows.push(r)
    g.pieces += r.stock_qty
  }
  return groups
}

/** Ready-made categories offered on the product form, per department (any other can be typed in) */
export const CATEGORY_PRESETS: Record<Department, string[]> = {
  men: ['Shirts', 'T-Shirts', 'Polos', 'Kurtas', 'Jeans', 'Trousers', 'Shorts', 'Jackets', 'Sweatshirts', 'Ethnic sets', 'Nightwear'],
  women: ['Dresses', 'Tops', 'T-Shirts', 'Shirts', 'Kurtas', 'Kurta sets', 'Sarees', 'Lehengas', 'Skirts', 'Jeans', 'Trousers', 'Co-ord sets', 'Jackets', 'Nightwear'],
  kids: ['Frocks', 'Dresses', 'T-Shirts', 'Shirts', 'Shorts', 'Jeans', 'Kurtas', 'Ethnic sets', 'Rompers', 'Sets', 'Nightwear'],
}

/** The presets for a department plus categories already in use there, without repeats (case-insensitive) */
export function categoryChoices(department: string | null | undefined, used: string[] = []): string[] {
  const out: string[] = []
  for (const c of [...(CATEGORY_PRESETS[department as Department] || []), ...used]) {
    if (c && !out.some((x) => x.toLowerCase() === c.toLowerCase())) out.push(c)
  }
  return out
}

/** Departments that have something on sale, in menu order (from /api/departments) */
export const liveDepartments = (rows: DepartmentRow[] | null | undefined) => DEPARTMENTS.filter((d) => rows?.some((r) => r.key === d.key && r.count > 0))
