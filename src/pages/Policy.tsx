import RichText from '../components/RichText'
import { Loading } from '../components/ui'
import { useStore } from '../context/StoreContext'
import useTitle from '../lib/useTitle'

/** The store as the API sends it, with the return policy (not in types.ts yet) */
type PolicyKind = 'shipping' | 'return' | 'privacy' | 'terms'

export const POLICIES: Record<PolicyKind, { title: string; field: 'shipping_policy' | 'return_policy' | 'privacy_policy' | 'terms'; path: string }> = {
  shipping: { title: 'Shipping policy', field: 'shipping_policy', path: '/shipping-policy' },
  return: { title: 'Return & refund policy', field: 'return_policy', path: '/return-policy' },
  privacy: { title: 'Privacy policy', field: 'privacy_policy', path: '/privacy-policy' },
  terms: { title: 'Terms & conditions', field: 'terms', path: '/terms' },
}

export default function Policy({ kind }: { kind: PolicyKind }) {
  const { store } = useStore()
  const page = POLICIES[kind]
  useTitle(page.title)
  if (!store) return <Loading />
  return (
    <div className="container-x max-w-3xl pt-12">
      <h1 className="font-display text-4xl font-semibold">{page.title}</h1>
      <div className="mt-8"><RichText text={store[page.field]} store={store} /></div>
    </div>
  )
}
