import MyOrders from '../../components/MyOrders'
import TrackForm from '../../components/TrackForm'
import { Empty } from '../../components/ui'
import type { MyOrder, OrderStatus } from '../../types'
import { AccountPage } from './AccountLayout'

const ON_THE_WAY: OrderStatus[] = ['paid', 'shipped']

export default function AccountTrack() {
  return (
    <AccountPage title="Track order" subtitle="Orders on their way to you, with the courier and tracking number once shipped.">
      <div className="card px-5">
        <MyOrders only={(o: MyOrder) => ON_THE_WAY.includes(o.status)} empty={<Empty icon="truck" title="Nothing on the way">Orders show here from payment until they are delivered.</Empty>} />
      </div>
      <div className="mt-10 max-w-md">
        <h3 className="text-lg font-semibold">Ordered as a guest?</h3>
        <p className="mt-1 text-sm text-stone-600">Orders placed without signing in aren't in your account. Find one with its order number and the mobile number or email used at checkout.</p>
        <TrackForm />
      </div>
    </AccountPage>
  )
}
