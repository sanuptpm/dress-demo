import { useSearchParams } from 'react-router-dom'
import { PageTitle } from './AdminLayout'
import Customers from './Customers'
import StaffTab from './Staff'

const TABS: ['staff' | 'customers', string][] = [['staff', 'Staff'], ['customers', 'Customers']]

/** Admin > Users: everyone who signs in, staff (to /admin) and customers (to the shop), on separate tabs */
export default function Users() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'customers' ? 'customers' : 'staff'
  return (
    <>
      <PageTitle title="Users" />
      <div role="tablist" aria-label="Users" className="mb-5 flex gap-1 border-b border-stone-200">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setParams({ tab: k })}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? 'border-ink text-ink' : 'border-transparent text-stone-500 hover:text-ink'}`}>{label}</button>
        ))}
      </div>
      <div role="tabpanel">{tab === 'staff' ? <StaffTab /> : <Customers />}</div>
    </>
  )
}
