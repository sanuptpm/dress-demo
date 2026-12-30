import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Empty, Loading } from '../components/ui'
import { DEPARTMENTS, departmentLabel } from '../lib/departments'
import { money } from '../lib/format'
import { useApi } from '../lib/hooks'
import type { AdminProduct } from '../types'
import { PageTitle } from './AdminLayout'

export default function Products() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [department, setDepartment] = useState('')
  const list = useApi<AdminProduct[]>('/api/admin/products', { q, status, department })
  return (
    <>
      <PageTitle title="Products" subtitle={list.data ? `${list.data.length} products` : ''} actions={<Button icon="plus" to="/admin/products/new">Add product</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search name or category" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto" value={department} onChange={(e) => setDepartment(e.target.value)} aria-label="Department">
          <option value="">All departments</option>{DEPARTMENTS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}<option value="none">Department not set</option>
        </select>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All</option><option value="active">On sale</option><option value="hidden">Hidden</option>
        </select>
      </div>
      {list.error ? <Alert>{list.error.message}</Alert> : !list.data ? <Loading /> : !list.data.length ? (
        <div className="card"><Empty title="No products">Add your first piece to start selling.</Empty></div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Product</th><th className="th">Department</th><th className="th">Category</th><th className="th text-right">Price</th><th className="th">Stock by size</th><th className="th">Status</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {list.data.map((p) => {
                const sizes = p.variants.filter((v) => v.is_active)
                return (
                  <tr key={p.id} className="cursor-pointer hover:bg-stone-50" onClick={() => navigate(`/admin/products/${p.id}`)}>
                    <td className="td">
                      <Link to={`/admin/products/${p.id}`} className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                        <span className="h-12 w-9 shrink-0 overflow-hidden rounded bg-sand">{p.images[0] && <img src={p.images[0]} alt="" className="h-full w-full object-cover" />}</span>
                        <span className="font-medium hover:underline">{p.name}{p.featured && <span className="ml-2 rounded bg-sand px-1.5 py-0.5 text-[11px] font-normal">Featured</span>}</span>
                      </Link>
                    </td>
                    <td className="td">{p.department ? departmentLabel(p.department) : <span className="text-amber-700">Not set</span>}</td>
                    <td className="td text-stone-600">{p.category || '—'}</td>
                    <td className="td text-right tabular-nums">{money(p.price)}</td>
                    <td className="td">
                      <div className="flex flex-wrap gap-1">
                        {sizes.map((v) => (
                          <span key={v.id} className={`rounded px-1.5 py-0.5 text-xs tabular-nums ${v.stock_qty === 0 ? 'bg-red-50 text-red-700' : v.stock_qty <= 3 ? 'bg-amber-50 text-amber-800' : 'bg-stone-100 text-stone-700'}`}>{v.size} · {v.stock_qty}</span>
                        ))}
                      </div>
                    </td>
                    <td className="td">{p.is_active ? <span className="text-emerald-700">On sale</span> : <span className="text-stone-400">Hidden</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
