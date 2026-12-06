import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/common/Feedback'
import { Button } from '@/components/common/Button'

export default function NotFound() {
  return <EmptyState title="Page not found" message="This route does not exist." action={<Link to="/"><Button variant="primary">Back to overview</Button></Link>} />
}
