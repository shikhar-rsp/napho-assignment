import {
  ArrowDownUp,
  Check,
  CircleDollarSign,
  Clock3,
  FileText,
} from 'lucide-react'
import type { Claim, ClaimStatus } from '../../api/types'
import { greeting, money } from '../../utils/claimFormat'

interface OverviewPanelProps {
  employee: boolean
  firstName: string
  claims: Claim[]
  allClaims: Claim[]
  history: Claim[]
  onOpenApprovals: () => void
}

export function OverviewPanel({
  employee,
  firstName,
  claims,
  allClaims,
  history,
  onOpenApprovals,
}: OverviewPanelProps) {
  const count = (status: ClaimStatus) =>
    allClaims.filter((claim) => claim.status === status).length
  const pendingAmount = claims
    .filter((claim) => claim.status === 'SUBMITTED')
    .reduce((total, claim) => total + claim.amount_paise, 0)

  const metrics = employee
    ? [
        { label: 'Total claims', value: allClaims.length, icon: <FileText size={18} />, tone: 'metric-slate' },
        { label: 'Pending review', value: count('SUBMITTED'), icon: <Clock3 size={18} />, tone: 'metric-amber' },
        { label: 'Approved', value: count('APPROVED'), icon: <Check size={18} />, tone: 'metric-green' },
        { label: 'Rejected', value: count('REJECTED'), icon: <ArrowDownUp size={18} />, tone: 'metric-red' },
        { label: 'Paid', value: count('PAID'), icon: <CircleDollarSign size={18} />, tone: 'metric-blue' },
      ]
    : [
        { label: 'Awaiting review', value: claims.length, icon: <Clock3 size={18} />, tone: 'metric-amber' },
        { label: 'Requested amount', value: money(pendingAmount), icon: <CircleDollarSign size={18} />, tone: 'metric-slate' },
        { label: 'Reviewed', value: history.length, icon: <Check size={18} />, tone: 'metric-green' },
      ]

  return (
    <>
      <div className="welcome-banner">
        <div className="welcome-copy">
          <span className="welcome-date">
            {new Date().toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </span>
          <h2>{greeting()}, {firstName}</h2>
          <p>
            {employee
              ? 'Your expenses, all in one place. Here’s where things stand.'
              : 'A clear view of employee reimbursement activity.'}
          </p>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="art-ring art-ring-one" />
          <div className="art-ring art-ring-two" />
          <div className="art-paper"><span>₹</span><i /><i /><i /></div>
          <div className="art-check"><Check size={15} /></div>
        </div>
      </div>

      <div className="section-heading">
        <div>
          <h2>{employee ? 'Your claims at a glance' : 'Review at a glance'}</h2>
          <p>
            {employee
              ? 'A quick summary of your reimbursement activity.'
              : 'Requests waiting for your attention.'}
          </p>
        </div>
        {!employee && (
          <button className="text-button" onClick={onOpenApprovals}>
            Open review queue <span>→</span>
          </button>
        )}
      </div>

      <div className="metric-grid">
        {metrics.map(({ label, value, icon, tone }) => (
          <div className="metric-card" key={label}>
            <div className="metric-top">
              <span>{label}</span>
              <span className={`metric-icon ${tone}`}>{icon}</span>
            </div>
            <strong>{value}</strong>
            <small>
              {label === 'Awaiting review'
                ? 'Needs your attention'
                : label === 'Requested amount'
                  ? 'Across pending requests'
                  : 'Based on your claims'}
            </small>
          </div>
        ))}
      </div>
    </>
  )
}
