import { Button, Empty } from '../components/ui'

export default function NotFound() {
  return <div className="container-x pt-10"><Empty title="Page not found">That page doesn't exist.<div className="mt-4"><Button to="/" variant="secondary">Go home</Button></div></Empty></div>
}
