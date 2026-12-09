import { useMemo, useState } from 'react'
import { Check, FilePlus2, X } from 'lucide-react'
import { api, ApiError } from '../api/client'
import type { Claim, ClaimDetail, ClaimStatus, User } from '../api/types'
import { AppShell, type WorkspaceTab } from '../components/layout/AppShell'
import { DemoLogin } from '../features/auth/DemoLogin'
import { useDemoSession } from '../features/auth/useDemoSession'
import { ClaimDetailPanel } from '../features/claims/ClaimDetailPanel'
import { ClaimEditor } from '../features/claims/ClaimEditor'
import { ClaimList, type ClaimListProps } from '../features/claims/ClaimList'
import { useClaimData } from '../features/claims/useClaimData'
import { OverviewPanel } from '../features/dashboard/OverviewPanel'

function App() {
  const {
    users,
    user,
    loginError,
    loadingUsers,
    switchingUser,
    selectUser,
    signOut,
  } = useDemoSession()
  const [tab, setTab] = useState<WorkspaceTab>('overview')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ClaimStatus | 'ALL'>('ALL')
  const [employeeFilter, setEmployeeFilter] = useState('ALL')
  const [detail, setDetail] = useState<ClaimDetail | null>(null)
  const [editor, setEditor] = useState<Claim | 'new' | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const { claims, history, loading, error: dataError, setError: setDataError } =
    useClaimData(user, refreshToken)

  const allClaims = useMemo(() => {
    if (user?.role !== 'APPROVER') return claims
    const queueIds = new Set(claims.map((claim) => claim.id))
    return [...claims, ...history.filter((claim) => !queueIds.has(claim.id))]
  }, [user, claims, history])

  const visibleClaims = useMemo(
    () =>
      allClaims.filter((claim) => {
        const matchesStatus = filter === 'ALL' || claim.status === filter
        const matchesEmployee =
          employeeFilter === 'ALL' || claim.employee_name === employeeFilter
        const searchText = `${claim.title} ${claim.id} ${claim.employee_name}`.toLowerCase()
        const matchesQuery = !query || searchText.includes(query.toLowerCase())
        return matchesStatus && matchesEmployee && matchesQuery
      }),
    [allClaims, filter, employeeFilter, query],
  )

  const chooseAccount = async (selected: User) => {
    const currentUser = await selectUser(selected)
    if (!currentUser) return

    setDetail(null)
    setEditor(null)
    setError('')
    setDataError('')
    setNotice('')
    setTab('overview')
    setFilter('ALL')
    setEmployeeFilter('ALL')
    setQuery('')
  }

  const openDetail = async (claim: Claim) => {
    if (!user) return
    setError('')
    setDataError('')
    try {
      setDetail(await api.detail(user.id, claim.id))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load claim.')
    }
  }

  const mutate = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    setDataError('')
    setNotice('')

    try {
      await work()
      setDetail(null)
      setEditor(null)
      setRefreshToken((current) => current + 1)
      setNotice('Action completed successfully. Your claims have been refreshed.')
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 409) {
        setRefreshToken((current) => current + 1)
        if (detail && user) {
          void api.detail(user.id, detail.id).then(setDetail).catch(() => setDetail(null))
        }
        if (editor) setEditor(null)
        const version = requestError.currentVersion
          ? ` (Current version: ${requestError.currentVersion})`
          : ''
        setError(
          `${requestError.message}${version}. The latest claims are being loaded; reopen the claim before retrying.`,
        )
      } else {
        setError(requestError instanceof Error ? requestError.message : 'Action failed.')
      }
    } finally {
      setBusy(false)
    }
  }

  if (!user) {
    return (
      <DemoLogin
        users={users}
        loading={loadingUsers}
        busy={switchingUser}
        error={loginError}
        onChoose={(selected) => void chooseAccount(selected)}
      />
    )
  }

  const employee = user.role === 'EMPLOYEE'
  const viewTitle = employee
    ? 'My reimbursements'
    : tab === 'review'
      ? 'Review queue'
      : 'Reimbursement overview'
  const pageError = error || dataError

  const listProps: ClaimListProps = {
    claims: visibleClaims,
    loading: busy || loading,
    employee,
    employees: allClaims.map((claim) => claim.employee_name),
    query,
    setQuery,
    filter,
    setFilter,
    employeeFilter,
    setEmployeeFilter,
    onOpen: (claim) => void openDetail(claim),
    onEdit: setEditor,
    onCreate: () => setEditor('new'),
    onSubmit: (claim) => void mutate(() => api.submit(user.id, claim.id, claim.version)),
    onDelete: (claim) => {
      if (window.confirm(`Delete draft “${claim.title}”? This will move it out of your active claims.`)) {
        void mutate(() => api.remove(user.id, claim.id, claim.version))
      }
    },
    onApprove: (claim) => void openDetail(claim),
  }

  return (
    <AppShell
      user={user}
      users={users}
      activeTab={tab}
      pageTitle={viewTitle}
      pendingCount={claims.length}
      switchingUser={switchingUser}
      onNavigate={setTab}
      onSwitchAccount={(selected) => void chooseAccount(selected)}
      onSignOut={signOut}
    >
      <section className="page-content">
        <div className="page-heading">
          <div>
            <div className="eyebrow">{employee ? 'EMPLOYEE PORTAL' : 'FINANCE OPERATIONS'}</div>
            <h1>{viewTitle}</h1>
            <p>
              {employee
                ? 'Track, manage and submit your work expenses.'
                : 'Review employee expenses and manage reimbursements.'}
            </p>
          </div>
          {employee && (
            <button
              className="button button-primary"
              disabled={busy}
              onClick={() => setEditor('new')}
            >
              <FilePlus2 size={17} /> New claim
            </button>
          )}
        </div>

        {pageError && (
          <div className="alert-error" role="alert">
            <X size={17} />
            <span>{pageError}</span>
            <button
              onClick={() => {
                setError('')
                setDataError('')
              }}
              aria-label="Dismiss error"
            >
              <X size={16} />
            </button>
          </div>
        )}
        {notice && (
          <div className="alert-success" role="status">
            <Check size={17} />
            <span>{notice}</span>
            <button onClick={() => setNotice('')} aria-label="Dismiss message">
              <X size={16} />
            </button>
          </div>
        )}

        {tab === 'overview' && (
          <>
            <OverviewPanel
              employee={employee}
              firstName={user.name.split(' ')[0]}
              claims={claims}
              allClaims={allClaims}
              history={history}
              onOpenApprovals={() => setTab('review')}
            />
            <ClaimList {...listProps} />
          </>
        )}
        {(tab === 'claims' || tab === 'review') && <ClaimList {...listProps} />}
      </section>

      {detail && (
        <ClaimDetailPanel
          detail={detail}
          user={user}
          users={users}
          busy={busy}
          onClose={() => setDetail(null)}
          onEdit={() => setEditor(detail)}
          onRefresh={() => void openDetail(detail)}
          onSubmit={() => void mutate(() => api.submit(user.id, detail.id, detail.version))}
          onDelete={() => {
            if (window.confirm(`Delete draft “${detail.title}”?`)) {
              void mutate(() => api.remove(user.id, detail.id, detail.version))
            }
          }}
          onApprove={(amount, comment) =>
            void mutate(() => api.approve(user.id, detail.id, detail.version, amount, comment))
          }
          onReject={(comment) =>
            void mutate(() => api.reject(user.id, detail.id, detail.version, comment))
          }
          onPay={() => void mutate(() => api.markPaid(user.id, detail.id, detail.version))}
        />
      )}

      {editor && (
        <ClaimEditor
          initial={editor === 'new' ? null : editor}
          busy={busy}
          error={pageError}
          onClose={() => {
            setEditor(null)
            setError('')
          }}
          onSave={(input, resubmit) =>
            void mutate(async () => {
              if (editor === 'new') return api.create(user.id, input)
              const updated = await api.update(user.id, editor.id, editor.version, input)
              return resubmit ? api.submit(user.id, updated.id, updated.version) : updated
            })
          }
        />
      )}
    </AppShell>
  )
}

export default App
