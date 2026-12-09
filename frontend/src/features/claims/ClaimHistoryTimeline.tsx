import type { ClaimEvent, User } from '../../api/types'
import { statusLabels, timestamp, money } from '../../utils/claimFormat'

interface ClaimHistoryTimelineProps {
  events: ClaimEvent[]
  currentUser: User
  users: User[]
}

export function ClaimHistoryTimeline({ events, currentUser, users }: ClaimHistoryTimelineProps) {
  const chronologicalEvents = [...events].sort(
    (left, right) => left.created_at.localeCompare(right.created_at) || left.id - right.id,
  )

  if (chronologicalEvents.length === 0) {
    return <div className="timeline-empty">No history yet.</div>
  }

  return (
    <div className="timeline">
      {chronologicalEvents.map((event, index) => {
        const actor = users.find((user) => user.id === event.actor_id)
        const action = event.action.replace('CLAIM_', '').replaceAll('_', ' ').toLowerCase()

        return (
          <div className="timeline-item" key={event.id}>
            <span className={`timeline-marker ${index === chronologicalEvents.length - 1 ? 'current' : ''}`}>
              <span />
            </span>
            <div className="timeline-content">
              <div className="timeline-action">{action}</div>
              <p>
                {event.actor_id === currentUser.id ? 'You' : actor?.name ?? `User ${event.actor_id}`}
                {event.from_status && event.to_status && (
                  <> · {statusLabels[event.from_status]} → {statusLabels[event.to_status]}</>
                )}
              </p>
              {event.comment && <blockquote>{event.comment}</blockquote>}
              {event.approved_amount_paise !== null && event.approved_amount_paise !== undefined && (
                <p className="event-amount">Approved {money(event.approved_amount_paise)}</p>
              )}
              <time>{timestamp(event.created_at)}</time>
            </div>
          </div>
        )
      })}
    </div>
  )
}
