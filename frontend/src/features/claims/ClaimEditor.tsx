import { useState, type FormEvent, type MouseEvent } from 'react'
import { Check, X } from 'lucide-react'
import type { Claim, ClaimInput } from '../../api/types'
import { Dropdown } from '../../components/ui/Dropdown'

interface ClaimEditorProps {
  initial: Claim | null
  busy: boolean
  error: string
  onClose: () => void
  onSave: (input: ClaimInput, resubmit: boolean) => void
}

const categories: ClaimInput['category'][] = ['TRAVEL', 'MEALS', 'SUPPLIES', 'OTHER']
const categoryLabels: Record<ClaimInput['category'], string> = {
  TRAVEL: 'Travel',
  MEALS: 'Meals',
  SUPPLIES: 'Supplies',
  OTHER: 'Other',
}

export function ClaimEditor({ initial, busy, error, onClose, onSave }: ClaimEditorProps) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [category, setCategory] = useState<ClaimInput['category']>(initial?.category ?? 'TRAVEL')
  const [merchant, setMerchant] = useState(initial?.merchant ?? '')
  const [date, setDate] = useState(initial?.expense_date ?? new Date().toISOString().slice(0, 10))
  const [amount, setAmount] = useState(initial?.amount_rupees ?? '')
  const [validation, setValidation] = useState('')

  const save = (event: FormEvent | MouseEvent, resubmit = false) => {
    event.preventDefault()

    if (!title.trim() || !description.trim() || !amount.trim() || !date) {
      setValidation('Complete all required fields before saving.')
      return
    }
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) {
      setValidation('Enter a positive amount with no more than two decimal places.')
      return
    }

    setValidation('')
    onSave(
      {
        title: title.trim(),
        description: description.trim(),
        category,
        merchant: merchant.trim() || null,
        amount: amount.trim(),
        expense_date: date,
      },
      resubmit,
    )
  }

  const isRejected = initial?.status === 'REJECTED'
  const today = new Date().toISOString().slice(0, 10)

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="editor-modal" aria-labelledby="claim-editor-title">
        <header className="modal-header">
          <div>
            <div className="eyebrow">
              {initial ? `CLAIM · CLM-${String(initial.id).padStart(4, '0')}` : 'NEW REIMBURSEMENT'}
            </div>
            <h2 id="claim-editor-title">{initial ? 'Edit claim' : 'Create a claim'}</h2>
            <p>
              {isRejected
                ? 'Save corrections as rejected or resubmit them for approval.'
                : 'Add the details for your work expense.'}
            </p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close" disabled={busy}>
            <X size={19} />
          </button>
        </header>

        <form onSubmit={(event) => save(event, isRejected)}>
          <div className="form-grid">
            <label className="form-field full-width">
              <span>Claim title <i>*</i></span>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={160}
                placeholder="e.g. Client visit to Bengaluru"
                required
              />
              <small>A short summary of what this expense was for.</small>
            </label>

            <label className="form-field full-width">
              <span>Description <i>*</i></span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={5000}
                rows={3}
                placeholder="Add context that will help your approver understand this expense."
                required
              />
            </label>

            <label className="form-field">
              <span>Category <i>*</i></span>
              <Dropdown
                ariaLabel="Category"
                className="category-dropdown"
                value={category}
                options={categories.map((value) => ({ value, label: categoryLabels[value] }))}
                onChange={(value) => setCategory(value as ClaimInput['category'])}
              />
            </label>

            <label className="form-field">
              <span>Merchant <small>(optional)</small></span>
              <input
                value={merchant}
                onChange={(event) => setMerchant(event.target.value)}
                maxLength={160}
                placeholder="e.g. Indigo, Taj Hotels"
              />
            </label>

            <label className="form-field">
              <span>Expense date <i>*</i></span>
              <input
                type="date"
                value={date}
                max={today}
                onChange={(event) => setDate(event.target.value)}
                required
              />
            </label>

            <label className="form-field">
              <span>Requested amount <i>*</i></span>
              <div className="money-input">
                <span>₹</span>
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                  required
                />
                <span className="currency-note">INR</span>
              </div>
              <small>Use rupees. Up to two decimal places.</small>
            </label>
          </div>

          {(validation || error) && (
            <div className="inline-error" role="alert">{validation || error}</div>
          )}

          <footer className="modal-footer">
            <button type="button" className="button button-plain" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            {isRejected && (
              <button
                type="button"
                className="button button-plain"
                disabled={busy}
                onClick={(event) => save(event, false)}
              >
                Save changes
              </button>
            )}
            <button className="button button-primary" disabled={busy}>
              {busy ? (
                <><span className="button-spinner" /> Saving…</>
              ) : (
                <>
                  <Check size={16} />
                  {isRejected ? 'Save & resubmit' : `Save ${initial ? 'changes' : 'draft'}`}
                </>
              )}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}
