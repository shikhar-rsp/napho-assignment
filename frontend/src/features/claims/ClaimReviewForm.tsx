import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import type { ClaimDetail } from '../../api/types'

interface ClaimReviewFormProps {
  claim: ClaimDetail
  busy: boolean
  onApprove: (amount: string, comment: string) => void
  onReject: (comment: string) => void
}

export function ClaimReviewForm({ claim, busy, onApprove, onReject }: ClaimReviewFormProps) {
  const [amount, setAmount] = useState(claim.amount_rupees)
  const [comment, setComment] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setAmount(claim.amount_rupees)
    setComment('')
    setRejecting(false)
    setError('')
  }, [claim.id, claim.version, claim.amount_rupees])

  const approve = () => {
    if (
      !/^\d+(\.\d{1,2})?$/.test(amount) ||
      Number(amount) <= 0 ||
      Number(amount) > Number(claim.amount_rupees)
    ) {
      setError('Approved amount must be positive and no greater than the requested amount.')
      return
    }
    setError('')
    onApprove(amount, comment)
  }

  const reject = () => {
    if (!comment.trim()) {
      setError('A rejection comment is required.')
      return
    }
    setError('')
    onReject(comment.trim())
  }

  return (
    <div className="review-box">
      <h3>Review this claim</h3>
      <label className="form-field">
        <span>Approved amount</span>
        <div className="money-input">
          <span>₹</span>
          <input
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <button type="button" onClick={() => setAmount(claim.amount_rupees)}>
            Full amount
          </button>
        </div>
        <small>Lower than requested? This will be recorded as a partial approval.</small>
      </label>

      <label className="form-field">
        <span>{rejecting ? 'Rejection comment' : 'Comment'} {rejecting && <i>*</i>}</span>
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={2}
          placeholder={rejecting ? 'Explain why this claim is being rejected…' : 'Optional note for the employee…'}
        />
      </label>

      {error && <div className="inline-error" role="alert">{error}</div>}
      <div className="review-actions">
        <button
          className="button button-danger"
          onClick={() => (rejecting ? reject() : setRejecting(true))}
          disabled={busy}
        >
          {rejecting ? 'Confirm rejection' : 'Reject'}
        </button>
        <button className="button button-primary" onClick={approve} disabled={busy}>
          <Check size={16} /> Approve
        </button>
        {rejecting && (
          <button
            className="button button-plain"
            onClick={() => {
              setRejecting(false)
              setError('')
            }}
            disabled={busy}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  )
}
