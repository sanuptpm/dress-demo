import { Link, Navigate } from 'react-router-dom'
import TrackForm from '../components/TrackForm'
import { useCustomer } from '../context/CustomerAuth'

/** Guests find an order here; signed-in customers have Track order in their account */
export default function Track() {
  const { signedIn } = useCustomer()
  if (signedIn) return <Navigate to="/account/track" replace />
  return (
    <div className="container-x max-w-md pt-12">
      <h1 className="font-display text-4xl font-semibold">Track your order</h1>
      <p className="mt-2 text-stone-600">Enter your order number and the mobile number or email you used at checkout.</p>
      <TrackForm />
      <p className="mt-6 text-center text-sm text-stone-600">Have an account? <Link to="/account/login" state={{ from: '/account/track' }} className="font-medium text-ink underline">Sign in</Link> to see all your orders.</p>
    </div>
  )
}
