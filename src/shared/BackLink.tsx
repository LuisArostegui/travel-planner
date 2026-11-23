import { Link } from 'react-router'
import { strings } from './strings'
import { ui } from './ui'

export function BackLink() {
  return (
    <Link to="/" className={`${ui.secondaryAction} -ml-3`}>
      <span aria-hidden="true">←</span>
      {strings.backToTrips}
    </Link>
  )
}
