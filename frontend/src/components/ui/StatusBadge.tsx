import type { ClaimStatus } from '../../api/types'
import { statusLabels } from '../../utils/claimFormat'

interface StatusBadgeProps {
  status: ClaimStatus
}

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span className={`status-badge status-${status.toLowerCase()}`}>
      <i />
      {statusLabels[status]}
    </span>
  )
}
