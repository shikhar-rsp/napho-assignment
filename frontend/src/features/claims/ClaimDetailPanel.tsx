import { ArrowDownUp, Check, CircleDollarSign, FileText, X } from 'lucide-react'
import type { ClaimDetail, User } from '../../api/types'
import { dateLabel, money, timestamp } from '../../utils/claimFormat'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { ClaimHistoryTimeline } from './ClaimHistoryTimeline'
import { ClaimReviewForm } from './ClaimReviewForm'

interface ClaimDetailPanelProps {
  detail: ClaimDetail
  user: User
  users: User[]
  busy: boolean
  onClose: () => void
  onEdit: () => void
  onSubmit: () => void
  onDelete: () => void
  onApprove: (amount: string, comment: string) => void
  onReject: (comment: string) => void
  onPay: () => void
  onRefresh: () => void
}

export function ClaimDetailPanel({
  detail,
  user,
  users,
  busy,
  onClose,
  onEdit,
  onSubmit,
  onDelete,
  onApprove,
  onReject,
  onPay,
  onRefresh,
}: ClaimDetailPanelProps) {
  const isApprover = user.role === 'APPROVER'
  const latestRejection = [...detail.events]
    .reverse()
    .find((event) => event.action === 'CLAIM_REJECTED')
  const isPartialApproval =
    detail.approved_amount_paise !== null &&
    detail.approved_amount_paise < detail.amount_paise

  return (
    <div
      className="detail-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside className="detail-panel" aria-label={`Claim ${detail.id} details`}>
        <header className="detail-header">
          <div className="detail-id">
            <span className="claim-doc"><FileText size={17} /></span>
            <span>CLM-{String(detail.id).padStart(4, '0')}</span>
            <StatusBadge status={detail.status} />
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close detail">
            <X size={19} />
          </button>
        </header>

        <div className="detail-scroll">
          <div className="detail-title-wrap">
            <h2>{detail.title}</h2>
            <p>Submitted {detail.submitted_at ? timestamp(detail.submitted_at) : 'as a draft'}</p>
          </div>

          <div className="amount-summary">
            <span>Requested amount</span>
            <strong>{money(detail.amount_paise)}</strong>
            {detail.approved_amount_paise !== null && (
              <div className={`approved-inline ${isPartialApproval ? 'partial-inline' : ''}`}>
                <Check size={14} />
                {money(detail.approved_amount_paise)} approved
                {isPartialApproval && <b>Partial</b>}
              </div>
            )}
          </div>

          <div className="detail-info-grid">
            <Info label="Employee" value={detail.employee_name} />
            <Info label="Category" value={detail.category.toLowerCase()} />
            <Info label="Expense date" value={dateLabel(detail.expense_date)} />
            <Info label="Merchant" value={detail.merchant || 'Not provided'} />
          </div>

          <div className="description-block">
            <h3>Expense description</h3>
            <p>{detail.description}</p>
          </div>

          {isApprover && detail.status === 'SUBMITTED' && (
            <ClaimReviewForm
              claim={detail}
              busy={busy}
              onApprove={onApprove}
              onReject={onReject}
            />
          )}

          {isApprover && detail.status === 'APPROVED' && (
            <div className="paid-action">
              <div>
                <strong>Ready to pay</strong>
                <span>Mark this reimbursement as paid after processing.</span>
              </div>
              <button className="button button-primary" onClick={onPay} disabled={busy}>
                <CircleDollarSign size={16} /> Mark as paid
              </button>
            </div>
          )}

          {detail.status === 'REJECTED' && latestRejection && (
            <div className="rejection-note">
              <strong>Returned for correction</strong>
              <p>{latestRejection.comment || 'No comment was provided.'}</p>
            </div>
          )}

          <div className="history-heading">
            <div>
              <h3>Claim history</h3>
              <p>Every action recorded for this claim.</p>
            </div>
            <button className="icon-button" onClick={onRefresh} aria-label="Refresh history">
              <ArrowDownUp size={16} />
            </button>
          </div>
          <ClaimHistoryTimeline events={detail.events} currentUser={user} users={users} />
        </div>

        <footer className="detail-footer">
          {user.role === 'EMPLOYEE' && detail.status === 'DRAFT' && (
            <>
              <button className="button button-plain danger-text" onClick={onDelete} disabled={busy}>
                Delete draft
              </button>
              <button className="button button-plain" onClick={onEdit} disabled={busy}>
                Edit
              </button>
              <button className="button button-primary" onClick={onSubmit} disabled={busy}>
                Submit for review <span>→</span>
              </button>
            </>
          )}
          {user.role === 'EMPLOYEE' && detail.status === 'REJECTED' && (
            <button className="button button-primary full-button" onClick={onEdit} disabled={busy}>
              Correct this claim <span>→</span>
            </button>
          )}
        </footer>
      </aside>
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-info">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}
