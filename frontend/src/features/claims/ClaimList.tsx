import { FilePlus2, FileText, Search } from 'lucide-react'
import type { Claim, ClaimStatus } from '../../api/types'
import { Dropdown } from '../../components/ui/Dropdown'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { dateLabel, money, statusLabels } from '../../utils/claimFormat'

export interface ClaimListProps {
  claims: Claim[]
  loading: boolean
  employee: boolean
  employees: string[]
  query: string
  setQuery: (value: string) => void
  filter: ClaimStatus | 'ALL'
  setFilter: (value: ClaimStatus | 'ALL') => void
  employeeFilter: string
  setEmployeeFilter: (value: string) => void
  onOpen: (claim: Claim) => void
  onEdit: (claim: Claim) => void
  onCreate: () => void
  onSubmit: (claim: Claim) => void
  onDelete: (claim: Claim) => void
  onApprove?: (claim: Claim) => void
}

export function ClaimList({
  claims,
  loading,
  employee,
  employees,
  query,
  setQuery,
  filter,
  setFilter,
  employeeFilter,
  setEmployeeFilter,
  onOpen,
  onEdit,
  onCreate,
  onSubmit,
  onDelete,
  onApprove,
}: ClaimListProps) {
  const employeeNames = [...new Set(employees)].sort()
  const hasFilters = Boolean(query) || filter !== 'ALL' || employeeFilter !== 'ALL'

  return (
    <div className="claims-section">
      <div className="section-heading list-heading">
        <div>
          <h2>{employee ? 'Recent claims' : 'Reimbursement activity'}</h2>
          <p>
            {employee
              ? 'Your submitted expenses and their latest status.'
              : 'Submitted requests and previously reviewed claims.'}
          </p>
        </div>
        <span className="count-pill">
          {claims.length} {claims.length === 1 ? 'claim' : 'claims'}
        </span>
      </div>

      <div className="list-toolbar">
        <label className="search-field">
          <Search size={17} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by title, ID or employee"
          />
          <kbd>⌘ K</kbd>
        </label>
        <Dropdown
          ariaLabel="Filter by status"
          className="filter-dropdown"
          value={filter}
          options={[
            { value: 'ALL', label: 'All statuses' },
            ...(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAID'] as ClaimStatus[]).map(
              (status) => ({ value: status, label: statusLabels[status] }),
            ),
          ]}
          onChange={(value) => setFilter(value as ClaimStatus | 'ALL')}
        />
        {!employee && (
          <Dropdown
            ariaLabel="Filter by employee"
            className="filter-dropdown"
            value={employeeFilter}
            options={[
              { value: 'ALL', label: 'All employees' },
              ...employeeNames.map((name) => ({ value: name, label: name })),
            ]}
            onChange={setEmployeeFilter}
          />
        )}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{employee ? 'CLAIM' : 'EMPLOYEE / CLAIM'}</th>
              <th>CATEGORY</th>
              <th>EXPENSE DATE</th>
              <th>AMOUNT</th>
              <th>STATUS</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {loading && claims.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <div className="table-state"><span className="spinner" /> Loading claims…</div>
                </td>
              </tr>
            ) : claims.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <div className="empty-state">
                    <div className="empty-icon"><FileText size={21} /></div>
                    <strong>
                      {hasFilters
                        ? 'No matching claims'
                        : employee
                          ? 'No claims yet'
                          : 'Nothing needs review'}
                    </strong>
                    <p>
                      {hasFilters
                        ? 'Try adjusting your search or filters.'
                        : employee
                          ? 'Create a claim to start tracking your work expenses.'
                          : 'New submitted claims will appear here.'}
                    </p>
                    {employee && !hasFilters && (
                      <button className="button button-primary button-small" onClick={onCreate}>
                        <FilePlus2 size={15} /> Create your first claim
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              claims.map((claim) => (
                <tr key={claim.id}>
                  <td>
                    <button className="claim-title" onClick={() => onOpen(claim)}>
                      <span className="claim-doc"><FileText size={16} /></span>
                      <span>
                        <strong>{claim.title}</strong>
                        <small>
                          CLM-{String(claim.id).padStart(4, '0')}
                          {!employee && ` · ${claim.employee_name}`}
                        </small>
                      </span>
                    </button>
                  </td>
                  <td><span className="category-label">{claim.category.toLowerCase()}</span></td>
                  <td>{dateLabel(claim.expense_date)}</td>
                  <td className="amount-cell">
                    {money(claim.amount_paise)}
                    {claim.approved_amount_paise !== null &&
                      claim.approved_amount_paise < claim.amount_paise && (
                        <small className="partial-hint">
                          {money(claim.approved_amount_paise)} approved
                        </small>
                      )}
                  </td>
                  <td><StatusBadge status={claim.status} /></td>
                  <td>
                    <div className="row-actions">
                      {employee && claim.status === 'DRAFT' && (
                        <>
                          <button className="action-link" onClick={() => onEdit(claim)}>Edit</button>
                          <button
                            className="action-link"
                            disabled={loading}
                            onClick={() => onSubmit(claim)}
                          >
                            Submit
                          </button>
                        </>
                      )}
                      {employee && claim.status === 'REJECTED' && (
                        <button className="action-link" onClick={() => onEdit(claim)}>Correct</button>
                      )}
                      {!employee && onApprove && claim.status === 'SUBMITTED' && (
                        <button className="action-link" onClick={() => onApprove(claim)}>Review</button>
                      )}
                      <button
                        className="more-button"
                        aria-label={`View ${claim.title}`}
                        onClick={() => onOpen(claim)}
                      >
                        ···
                      </button>
                      {employee && claim.status === 'DRAFT' && (
                        <button
                          className="more-button danger-more"
                          title="Delete draft"
                          disabled={loading}
                          onClick={() => onDelete(claim)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="table-footer">
        <span>
          Showing <strong>{claims.length}</strong> {claims.length === 1 ? 'result' : 'results'}
        </span>
        <span>Updated just now <i className="live-dot" /></span>
      </div>
    </div>
  )
}
