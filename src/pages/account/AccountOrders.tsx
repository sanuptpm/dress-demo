import MyOrders from '../../components/MyOrders'
import { AccountPage } from './AccountLayout'

export default function AccountOrders() {
  return (
    <AccountPage title="My orders" subtitle="Every order you placed while signed in. Open one for its details, payment and invoice.">
      <div className="card px-5"><MyOrders /></div>
    </AccountPage>
  )
}
