import { useSearchParams } from 'react-router-dom'
import ProductCard from '../components/ProductCard'
import { Alert, Empty, Loading } from '../components/ui'
import { useDepartments } from '../context/Departments'
import { DEPARTMENTS, departmentLabel } from '../lib/departments'
import { useApi } from '../lib/hooks'
import useTitle from '../lib/useTitle'
import type { Category, ProductCard as Card } from '../types'

export default function Shop() {
  const [params, setParams] = useSearchParams()
  const { live } = useDepartments()
  const department = DEPARTMENTS.some((d) => d.key === params.get('department')) ? params.get('department') : ''
  const category = params.get('category') || ''
  const sort = params.get('sort') || 'new'
  const list = useApi<Card[]>('/api/products', { department, category, sort })
  useTitle([category, department && DEPARTMENTS.find((d) => d.key === department)?.label].filter(Boolean).join(' · ') || 'Shop')
  const cats = useApi<Category[]>('/api/categories', { department })
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v); else p.delete(k)
    if (k === 'department') p.delete('category')   // each department has its own categories
    setParams(p, { replace: true })
  }
  const title = [departmentLabel(department), category].filter(Boolean).join(' · ') || 'All clothing'
  const chip = (active: boolean) => `shrink-0 rounded-full px-4 py-2 text-sm transition-colors ${active ? 'bg-ink text-white' : 'border border-stone-300 bg-white hover:border-ink'}`

  return (
    <div className="container-x pt-10">
      <h1 className="font-display text-4xl font-semibold">{title}</h1>
      {live.length > 1 && <div className="mt-6 flex gap-6 border-b border-stone-200" role="tablist" aria-label="Department">
        {[{ key: '', label: 'All' }, ...live].map((d) => (
          <button key={d.key} type="button" role="tab" aria-selected={department === d.key} onClick={() => set('department', d.key)}
            className={`-mb-px border-b-2 pb-3 text-sm font-medium ${department === d.key ? 'border-ink text-ink' : 'border-transparent text-stone-500 hover:text-ink'}`}>{d.label}</button>
        ))}
      </div>}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="-mx-4 flex flex-1 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <button type="button" className={chip(!category)} onClick={() => set('category', '')}>All</button>
          {(cats.data || []).map((c) => <button type="button" key={c.name} className={chip(category === c.name)} onClick={() => set('category', c.name)}>{c.name}</button>)}
        </div>
        <select className="input w-auto rounded-full" value={sort} onChange={(e) => set('sort', e.target.value === 'new' ? '' : e.target.value)} aria-label="Sort">
          <option value="new">Newest</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
      </div>
      <div className="mt-8">
        {list.error ? <Alert>{list.error.message}</Alert> : list.loading && !list.data ? <Loading /> : !list.data?.length ? (
          <Empty title="Nothing here yet">New pieces are on their way. Check back soon.</Empty>
        ) : (
          <>
            <p className="mb-4 text-sm text-stone-500">{list.data.length} piece{list.data.length === 1 ? '' : 's'}</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6 2xl:grid-cols-5">
              {list.data.map((p) => <ProductCard key={p.id} p={p} />)}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
