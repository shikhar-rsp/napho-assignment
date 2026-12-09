import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDownUp, Check, ChevronDown, CircleDollarSign, Clock3, FilePlus2, FileText, LayoutDashboard, LogOut, Menu, Search, ShieldCheck, X } from 'lucide-react'
import { api, ApiError } from '../api/client'
import type { Claim, ClaimDetail, ClaimInput, ClaimStatus, User } from '../api/types'

const statusLabels: Record<ClaimStatus, string> = { DRAFT: 'Draft', SUBMITTED: 'Pending review', APPROVED: 'Approved', REJECTED: 'Rejected', PAID: 'Paid' }
const money = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100)
const dateLabel = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const timestamp = (value: string) => new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

function App() {
  const [users, setUsers] = useState<User[]>([])
  const [user, setUser] = useState<User | null>(null)
  const [loginError, setLoginError] = useState('')
  const [loadingUsers, setLoadingUsers] = useState(true)
  const [tab, setTab] = useState<'overview' | 'claims' | 'review'>('overview')
  const [claims, setClaims] = useState<Claim[]>([])
  const [history, setHistory] = useState<Claim[]>([])
  const [busy, setBusy] = useState(false)
  const [loadingData, setLoadingData] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ClaimStatus | 'ALL'>('ALL')
  const [employeeFilter, setEmployeeFilter] = useState('ALL')
  const [detail, setDetail] = useState<ClaimDetail | null>(null)
  const [editor, setEditor] = useState<Claim | 'new' | null>(null)
  const [accountMenu, setAccountMenu] = useState(false)
  const [switchingUser, setSwitchingUser] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)

  useEffect(() => {
    api.demoUsers().then((rows) => {
      setUsers(rows)
      const saved = Number(localStorage.getItem('napho-demo-user'))
      const existing = rows.find((row) => row.id === saved)
      if (existing) return api.me(existing.id).then(setUser)
    }).catch((e: Error) => setLoginError(e.message)).finally(() => setLoadingUsers(false))
  }, [])

  useEffect(() => {
    let active = true
    if (!user) {
      setClaims([]); setHistory([]); setLoadingData(false)
      return () => { active = false }
    }
    setLoadingData(true); setError('')
    const loadCurrentUser = async () => {
      try {
        if (user.role === 'EMPLOYEE') {
          const result = await api.mine(user.id)
          if (active) { setClaims(result.items); setHistory([]) }
        } else {
          const [queue, reviewed] = await Promise.all([api.approvals(user.id), api.approvalHistory(user.id)])
          if (active) { setClaims(queue.items); setHistory(reviewed.items) }
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Could not load claims.')
      } finally {
        if (active) setLoadingData(false)
      }
    }
    void loadCurrentUser()
    return () => { active = false }
  }, [user, refreshToken])

  const allClaims = useMemo(() => user?.role === 'APPROVER' ? [...claims, ...history.filter((item) => !claims.some((claim) => claim.id === item.id))] : claims, [user, claims, history])
  const filtered = useMemo(() => allClaims.filter((claim) => (filter === 'ALL' || claim.status === filter) && (employeeFilter === 'ALL' || claim.employee_name === employeeFilter) && (!query || `${claim.title} ${claim.id} ${claim.employee_name}`.toLowerCase().includes(query.toLowerCase()))), [allClaims, filter, employeeFilter, query])
  const openDetail = async (claim: Claim) => {
    if (!user) return
    setError('')
    try { setDetail(await api.detail(user.id, claim.id)) } catch (e) { setError(e instanceof Error ? e.message : 'Could not load claim.') }
  }
  const mutate = async (work: () => Promise<unknown>, message?: string) => {
    setBusy(true); setError(''); setNotice('')
    try { await work(); setDetail(null); setEditor(null); setRefreshToken((n) => n + 1); setNotice(message || 'Action completed successfully. Your claims have been refreshed.') }
    catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setRefreshToken((n) => n + 1)
        if (detail && user) void api.detail(user.id, detail.id).then(setDetail).catch(() => setDetail(null))
        if (editor) setEditor(null)
        setError(`${e.message}${e.currentVersion ? ` (Current version: ${e.currentVersion})` : ''}. The latest claims are being loaded; reopen the claim before retrying.`)
      } else setError(e instanceof Error ? e.message : 'Action failed.')
    }
    finally { setBusy(false) }
  }
  const choose = async (selected: User) => {
    if (switchingUser) return
    setSwitchingUser(true)
    setLoginError('')
    try {
      const current = await api.me(selected.id)
      localStorage.setItem('napho-demo-user', String(current.id))
      setClaims([]); setHistory([]); setDetail(null); setEditor(null); setError(''); setNotice('')
      setUser(current); setTab('overview'); setFilter('ALL'); setEmployeeFilter('ALL'); setQuery(''); setAccountMenu(false)
    }
    catch (e) { setLoginError(e instanceof Error ? e.message : 'Could not select this account.') }
    finally { setSwitchingUser(false) }
  }

  if (!user) return <Login users={users} loading={loadingUsers} busy={switchingUser} error={loginError} onChoose={(u) => void choose(u)} />

  const employee = user.role === 'EMPLOYEE'
  const summary = (status: ClaimStatus) => allClaims.filter((claim) => claim.status === status).length
  const pendingAmount = claims.filter((claim) => claim.status === 'SUBMITTED').reduce((total, claim) => total + claim.amount_paise, 0)
  const viewTitle = employee ? 'My reimbursements' : tab === 'review' ? 'Review queue' : 'Reimbursement overview'

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'is-open' : ''}`}>
      <div className="brand"><span className="brand-mark">n</span><span>napho<span className="brand-dot">.</span></span><button className="icon-button mobile-close" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={18}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="side-nav">
        <button className={`nav-item ${tab === 'overview' ? 'active' : ''}`} onClick={() => { setTab('overview'); setMobileMenu(false) }}><LayoutDashboard size={18}/> Overview</button>
        <button className={`nav-item ${tab === 'claims' || tab === 'review' ? 'active' : ''}`} onClick={() => { setTab(employee ? 'claims' : 'review'); setMobileMenu(false) }}><FileText size={18}/> {employee ? 'My claims' : 'Claims to review'}{!employee && claims.length > 0 && <span className="nav-count">{claims.length}</span>}</button>
      </nav>
      <div className="sidebar-spacer"/>
      <div className="help-card"><div className="help-icon"><ShieldCheck size={16}/></div><strong>Expense guidance</strong><p>For policy questions, contact your finance administrator.</p></div>
      <div className="sidebar-foot">NAPHO FINANCE <span>·</span> 2026</div>
    </aside>
    {mobileMenu && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileMenu(false)}/>}
    <main className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Menu size={19}/></button><span className="breadcrumb">Workspace</span><span className="crumb-slash">/</span><span className="breadcrumb-current">{viewTitle}</span></div><div className="topbar-actions"><div className="account-wrap"><button className="account-button" onClick={() => setAccountMenu(!accountMenu)} disabled={switchingUser}><Avatar name={user.name}/><span className="account-copy"><strong>{user.name}</strong><small>{employee ? 'Employee' : 'Approver'}</small></span><ChevronDown size={15}/></button>{accountMenu && <div className="account-menu"><div className="account-menu-title">Switch demo account</div>{users.map((option) => <button key={option.id} disabled={switchingUser} onClick={() => void choose(option)}><Avatar name={option.name}/><span><b>{option.name}</b><small>{option.role === 'EMPLOYEE' ? 'Employee' : 'Approver'}</small></span>{option.id === user.id && <Check size={15} className="selected-check"/>}</button>)}<div className="menu-separator"/><button className="logout-item" disabled={switchingUser} onClick={() => { localStorage.removeItem('napho-demo-user'); setUser(null); setAccountMenu(false) }}><LogOut size={16}/> Sign out</button></div>}</div></div></header>
      <section className="page-content">
        <div className="page-heading"><div><div className="eyebrow">{employee ? 'EMPLOYEE PORTAL' : 'FINANCE OPERATIONS'}</div><h1>{viewTitle}</h1><p>{employee ? 'Track, manage and submit your work expenses.' : 'Review employee expenses and manage reimbursements.'}</p></div>{employee && <button className="button button-primary" disabled={busy} onClick={() => setEditor('new')}><FilePlus2 size={17}/> New claim</button>}</div>
        {error && <div className="alert-error" role="alert"><X size={17}/><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error"><X size={16}/></button></div>}
        {notice && <div className="alert-success" role="status"><Check size={17}/><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss message"><X size={16}/></button></div>}
        {tab === 'overview' && <>
          <div className="welcome-banner"><div className="welcome-copy"><span className="welcome-date">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span><h2>{greeting()}, {user.name.split(' ')[0]}</h2><p>{employee ? 'Your expenses, all in one place. Here’s where things stand.' : 'A clear view of employee reimbursement activity.'}</p></div><div className="welcome-art"><div className="art-ring art-ring-one"/><div className="art-ring art-ring-two"/><div className="art-paper"><span>₹</span><i/><i/><i/></div><div className="art-check"><Check size={15}/></div></div></div>
          <div className="section-heading"><div><h2>{employee ? 'Your claims at a glance' : 'Review at a glance'}</h2><p>{employee ? 'A quick summary of your reimbursement activity.' : 'Requests waiting for your attention.'}</p></div>{!employee && <button className="text-button" onClick={() => setTab('review')}>Open review queue <span>→</span></button>}</div>
          <div className="metric-grid">{(employee ? [
            ['Total claims', allClaims.length, <FileText size={18}/>, 'metric-slate'], ['Pending review', summary('SUBMITTED'), <Clock3 size={18}/>, 'metric-amber'], ['Approved', summary('APPROVED'), <Check size={18}/>, 'metric-green'], ['Rejected', summary('REJECTED'), <ArrowDownUp size={18}/>, 'metric-red'], ['Paid', summary('PAID'), <CircleDollarSign size={18}/>, 'metric-blue'],
          ] : [
            ['Awaiting review', claims.length, <Clock3 size={18}/>, 'metric-amber'], ['Requested amount', money(pendingAmount), <CircleDollarSign size={18}/>, 'metric-slate'], ['Reviewed', history.length, <Check size={18}/>, 'metric-green'],
          ]).map(([label, value, icon, tone]) => <div className="metric-card" key={String(label)}><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}>{icon}</span></div><strong>{value}</strong><small>{label === 'Awaiting review' ? 'Needs your attention' : label === 'Requested amount' ? 'Across pending requests' : 'Based on your claims'}</small></div>)}</div>
          <ClaimList claims={filtered} loading={busy || loadingData} employee={employee} employees={allClaims.map((claim) => claim.employee_name)} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} employeeFilter={employeeFilter} setEmployeeFilter={setEmployeeFilter} onOpen={openDetail} onEdit={setEditor} onCreate={() => setEditor('new')} onSubmit={(claim) => void mutate(() => api.submit(user.id, claim.id, claim.version))} onDelete={(claim) => { if (window.confirm(`Delete draft “${claim.title}”? This will move it out of your active claims.`)) void mutate(() => api.remove(user.id, claim.id, claim.version)) }} />
        </>}
        {(tab === 'claims' || tab === 'review') && <ClaimList claims={filtered} loading={busy || loadingData} employee={employee} employees={allClaims.map((claim) => claim.employee_name)} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} employeeFilter={employeeFilter} setEmployeeFilter={setEmployeeFilter} onOpen={openDetail} onEdit={setEditor} onCreate={() => setEditor('new')} onSubmit={(claim) => void mutate(() => api.submit(user.id, claim.id, claim.version))} onDelete={(claim) => { if (window.confirm(`Delete draft “${claim.title}”? This will move it out of your active claims.`)) void mutate(() => api.remove(user.id, claim.id, claim.version)) }} onApprove={(claim) => void openDetail(claim)} />}
      </section>
    </main>
    {detail && <DetailPanel detail={detail} user={user} users={users} busy={busy} onClose={() => setDetail(null)} onEdit={() => setEditor(detail)} onRefresh={() => void openDetail(detail)} onSubmit={() => void mutate(() => api.submit(user.id, detail.id, detail.version))} onDelete={() => { if (window.confirm(`Delete draft “${detail.title}”?`)) void mutate(() => api.remove(user.id, detail.id, detail.version)) }} onApprove={(amount, comment) => void mutate(() => api.approve(user.id, detail.id, detail.version, amount, comment))} onReject={(comment) => void mutate(() => api.reject(user.id, detail.id, detail.version, comment))} onPay={() => void mutate(() => api.markPaid(user.id, detail.id, detail.version))} />}
    {editor && <ClaimEditor initial={editor === 'new' ? null : editor} busy={busy} error={error} onClose={() => { setEditor(null); setError('') }} onSave={(input, resubmit) => void mutate(async () => {
      if (editor === 'new') return api.create(user.id, input)
      const updated = await api.update(user.id, editor.id, editor.version, input)
      return resubmit ? api.submit(user.id, updated.id, updated.version) : updated
    })} />}
  </div>
}

function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }
function Avatar({ name, large = false }: { name: string; large?: boolean }) { return <span className={`avatar ${large ? 'avatar-large' : ''}`}>{name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span> }
function Login({ users, loading, busy, error, onChoose }: { users: User[]; loading: boolean; busy: boolean; error: string; onChoose: (user: User) => void }) {
  return <main className="login-shell"><div className="login-brand"><span className="brand-mark">n</span> napho<span className="brand-dot">.</span></div><section className="login-card"><div className="login-symbol"><ShieldCheck size={22}/></div><div className="eyebrow">NAPHO FINANCE</div><h1>Welcome to your workspace</h1><p>Choose a demo account to continue. Your view will be tailored to your role.</p>{error && <div className="alert-error" role="alert">{error}</div>}<div className="demo-users">{loading ? <div className="loading-line">Loading demo accounts…</div> : users.map((user) => <button className="demo-user" key={user.id} disabled={busy} onClick={() => onChoose(user)}><Avatar name={user.name} large/><span><strong>{user.name}</strong><small>{user.role === 'EMPLOYEE' ? 'Employee account' : 'Approver account'} · {user.email}</small></span><span className="demo-arrow">{busy ? '…' : '→'}</span></button>)}</div><div className="login-note"><span/> Demo access · No password required</div></section><footer>© {new Date().getFullYear()} Napho Finance <span>·</span> Reimbursement management</footer></main>
}

type DropdownOption = { value: string; label: string }

function Dropdown({ ariaLabel, className = '', value, options, onChange }: { ariaLabel: string; className?: string; value: string; options: DropdownOption[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null)
  const controlRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selected = options.find((option) => option.value === value)

  useEffect(() => {
    if (!open) return
    const placeMenu = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const width = Math.min(Math.max(rect.width, 180), window.innerWidth - 16)
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
      const spaceBelow = window.innerHeight - rect.bottom - 12
      const spaceAbove = rect.top - 12
      const estimatedHeight = Math.min(320, Math.max(100, options.length * 40 + 8))
      const openAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow
      const maxHeight = Math.max(100, Math.min(320, openAbove ? spaceAbove : Math.max(100, spaceBelow)))
      const top = openAbove ? Math.max(8, rect.top - maxHeight - 6) : Math.min(rect.bottom + 6, window.innerHeight - maxHeight - 8)
      setPosition({ top, left, width, maxHeight })
    }
    const closeOutside = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !controlRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false)
        setPosition(null)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        setPosition(null)
        triggerRef.current?.focus()
      }
    }
    placeMenu()
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', placeMenu)
    window.addEventListener('scroll', placeMenu, true)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', placeMenu)
      window.removeEventListener('scroll', placeMenu, true)
    }
  }, [open, options.length])

  const moveMenuFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')
    if (!items?.length) return
    event.preventDefault()
    const index = Array.from(items).indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(index + step + items.length) % items.length].focus()
  }

  return <>
    <div className={`dropdown-control ${className}`} ref={controlRef}>
      <button ref={triggerRef} type="button" className="dropdown-trigger" aria-label={ariaLabel} aria-haspopup="menu" aria-expanded={open} onClick={() => { setPosition(null); setOpen((current) => !current) }}>
        <span>{selected?.label ?? value}</span><ChevronDown size={15} aria-hidden="true"/>
      </button>
    </div>
    {open && position && createPortal(
      <div ref={menuRef} className="dropdown-menu" role="menu" aria-label={ariaLabel} style={position} onKeyDown={moveMenuFocus}>
        {options.map((option) => <button key={option.value} type="button" role="menuitemradio" aria-checked={option.value === value} className={`dropdown-option ${option.value === value ? 'selected' : ''}`} onClick={() => { onChange(option.value); setOpen(false); setPosition(null); triggerRef.current?.focus() }}>{option.label}</button>)}
      </div>,
      document.body,
    )}
  </>
}

function ClaimList(props: { claims: Claim[]; loading: boolean; employee: boolean; employees: string[]; query: string; setQuery: (value: string) => void; filter: ClaimStatus | 'ALL'; setFilter: (value: ClaimStatus | 'ALL') => void; employeeFilter: string; setEmployeeFilter: (value: string) => void; onOpen: (claim: Claim) => void; onEdit: (claim: Claim) => void; onCreate: () => void; onSubmit: (claim: Claim) => void; onDelete: (claim: Claim) => void; onApprove?: (claim: Claim) => void }) {
  const { claims, loading, employee, employees, query, setQuery, filter, setFilter, employeeFilter, setEmployeeFilter, onOpen, onEdit, onCreate, onSubmit, onDelete, onApprove } = props
  const employeeNames = [...new Set(employees)].sort()
  return <div className="claims-section"><div className="section-heading list-heading"><div><h2>{employee ? 'Recent claims' : 'Reimbursement activity'}</h2><p>{employee ? 'Your submitted expenses and their latest status.' : 'Submitted requests and previously reviewed claims.'}</p></div><span className="count-pill">{claims.length} {claims.length === 1 ? 'claim' : 'claims'}</span></div><div className="list-toolbar"><label className="search-field"><Search size={17}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title, ID or employee"/><kbd>⌘ K</kbd></label><Dropdown ariaLabel="Filter by status" className="filter-dropdown" value={filter} options={[{ value: 'ALL', label: 'All statuses' }, ...(['DRAFT','SUBMITTED','APPROVED','REJECTED','PAID'] as ClaimStatus[]).map((status) => ({ value: status, label: statusLabels[status] }))]} onChange={(value) => setFilter(value as ClaimStatus | 'ALL')} />{!employee && <Dropdown ariaLabel="Filter by employee" className="filter-dropdown" value={employeeFilter} options={[{ value: 'ALL', label: 'All employees' }, ...employeeNames.map((name) => ({ value: name, label: name }))]} onChange={setEmployeeFilter} />}</div><div className="table-wrap"><table><thead><tr><th>{employee ? 'CLAIM' : 'EMPLOYEE / CLAIM'}</th><th>CATEGORY</th><th>EXPENSE DATE</th><th>AMOUNT</th><th>STATUS</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{loading && claims.length === 0 ? <tr><td colSpan={6}><div className="table-state"><span className="spinner"/> Loading claims…</div></td></tr> : claims.length === 0 ? <tr><td colSpan={6}><div className="empty-state"><div className="empty-icon"><FileText size={21}/></div><strong>{query || filter !== 'ALL' || employeeFilter !== 'ALL' ? 'No matching claims' : employee ? 'No claims yet' : 'Nothing needs review'}</strong><p>{query || filter !== 'ALL' || employeeFilter !== 'ALL' ? 'Try adjusting your search or filters.' : employee ? 'Create a claim to start tracking your work expenses.' : 'New submitted claims will appear here.'}</p>{employee && !query && filter === 'ALL' && <button className="button button-primary button-small" onClick={onCreate}><FilePlus2 size={15}/> Create your first claim</button>}</div></td></tr> : claims.map((claim) => <tr key={claim.id}><td><button className="claim-title" onClick={() => onOpen(claim)}><span className="claim-doc"><FileText size={16}/></span><span><strong>{claim.title}</strong><small>CLM-{String(claim.id).padStart(4, '0')}{!employee && ` · ${claim.employee_name}`}</small></span></button></td><td><span className="category-label">{claim.category.toLowerCase()}</span></td><td>{dateLabel(claim.expense_date)}</td><td className="amount-cell">{money(claim.amount_paise)}{claim.approved_amount_paise !== null && claim.approved_amount_paise < claim.amount_paise && <small className="partial-hint">{money(claim.approved_amount_paise)} approved</small>}</td><td><StatusBadge status={claim.status}/></td><td><div className="row-actions">{employee && claim.status === 'DRAFT' && <><button className="action-link" onClick={() => onEdit(claim)}>Edit</button><button className="action-link" disabled={loading} onClick={() => onSubmit(claim)}>Submit</button></>}{employee && claim.status === 'REJECTED' && <button className="action-link" onClick={() => onEdit(claim)}>Correct</button>}{!employee && onApprove && claim.status === 'SUBMITTED' && <button className="action-link" onClick={() => onApprove(claim)}>Review</button>}<button className="more-button" aria-label={`View ${claim.title}`} onClick={() => onOpen(claim)}>···</button>{employee && claim.status === 'DRAFT' && <button className="more-button danger-more" title="Delete draft" disabled={loading} onClick={() => onDelete(claim)}>×</button>}</div></td></tr>)}</tbody></table></div><div className="table-footer"><span>Showing <strong>{claims.length}</strong> {claims.length === 1 ? 'result' : 'results'}</span><span>Updated just now <i className="live-dot"/></span></div></div>
}

function StatusBadge({ status }: { status: ClaimStatus }) { return <span className={`status-badge status-${status.toLowerCase()}`}><i/>{statusLabels[status]}</span> }

function ClaimEditor({ initial, busy, error, onClose, onSave }: { initial: Claim | null; busy: boolean; error: string; onClose: () => void; onSave: (input: ClaimInput, resubmit: boolean) => void }) {
  const [title, setTitle] = useState(initial?.title ?? ''); const [description, setDescription] = useState(initial?.description ?? '')
  const [category, setCategory] = useState<ClaimInput['category']>(initial?.category ?? 'TRAVEL'); const [merchant, setMerchant] = useState(initial?.merchant ?? '')
  const [date, setDate] = useState(initial?.expense_date ?? new Date().toISOString().slice(0, 10)); const [amount, setAmount] = useState(initial?.amount_rupees ?? '')
  const [validation, setValidation] = useState('')
  const save = (e: React.FormEvent, resubmit = false) => { e.preventDefault(); if (!title.trim() || !description.trim() || !amount.trim() || !date) { setValidation('Complete all required fields before saving.'); return } if (!/^\d+(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) { setValidation('Enter a positive amount with no more than two decimal places.'); return } setValidation(''); onSave({ title: title.trim(), description: description.trim(), category, merchant: merchant.trim() || null, amount: amount.trim(), expense_date: date }, resubmit) }
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}><section className="editor-modal"><header className="modal-header"><div><div className="eyebrow">{initial ? `CLAIM · CLM-${String(initial.id).padStart(4, '0')}` : 'NEW REIMBURSEMENT'}</div><h2>{initial ? 'Edit claim' : 'Create a claim'}</h2><p>{initial?.status === 'REJECTED' ? 'Save corrections as rejected or resubmit them for approval.' : 'Add the details for your work expense.'}</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19}/></button></header><form onSubmit={(e) => save(e, initial?.status === 'REJECTED')}><div className="form-grid"><label className="form-field full-width"><span>Claim title <i>*</i></span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="e.g. Client visit to Bengaluru" required/><small>A short summary of what this expense was for.</small></label><label className="form-field full-width"><span>Description <i>*</i></span><textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} rows={3} placeholder="Add context that will help your approver understand this expense." required/></label><label className="form-field"><span>Category <i>*</i></span><Dropdown ariaLabel="Category" className="category-dropdown" value={category} options={[{ value: 'TRAVEL', label: 'Travel' }, { value: 'MEALS', label: 'Meals' }, { value: 'SUPPLIES', label: 'Supplies' }, { value: 'OTHER', label: 'Other' }]} onChange={(value) => setCategory(value as ClaimInput['category'])} /></label><label className="form-field"><span>Merchant <small>(optional)</small></span><input value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={160} placeholder="e.g. Indigo, Taj Hotels"/></label><label className="form-field"><span>Expense date <i>*</i></span><input type="date" value={date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} required/></label><label className="form-field"><span>Requested amount <i>*</i></span><div className="money-input"><span>₹</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" required/><span className="currency-note">INR</span></div><small>Use rupees. Up to two decimal places.</small></label></div>{(validation || error) && <div className="inline-error" role="alert">{validation || error}</div>}<footer className="modal-footer"><button type="button" className="button button-plain" onClick={onClose} disabled={busy}>Cancel</button>{initial?.status === 'REJECTED' && <button type="button" className="button button-plain" disabled={busy} onClick={(e) => save(e, false)}>Save changes</button>}<button className="button button-primary" disabled={busy}>{busy ? <><span className="button-spinner"/> Saving…</> : <><Check size={16}/> {initial?.status === 'REJECTED' ? 'Save & resubmit' : `Save ${initial ? 'changes' : 'draft'}`}</>}</button></footer></form></section></div>
}

function DetailPanel({ detail, user, users, busy, onClose, onEdit, onSubmit, onDelete, onApprove, onReject, onPay, onRefresh }: { detail: ClaimDetail; user: User; users: User[]; busy: boolean; onClose: () => void; onEdit: () => void; onSubmit: () => void; onDelete: () => void; onApprove: (amount: string, comment: string) => void; onReject: (comment: string) => void; onPay: () => void; onRefresh: () => void }) {
  const [amount, setAmount] = useState(detail.amount_rupees); const [comment, setComment] = useState(''); const [rejecting, setRejecting] = useState(false); const [localError, setLocalError] = useState('')
  useEffect(() => { setAmount(detail.amount_rupees); setComment(''); setRejecting(false) }, [detail.id, detail.version])
  const events = [...detail.events].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
  const isApprover = user.role === 'APPROVER'
  const doApprove = () => { if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0 || Number(amount) > Number(detail.amount_rupees)) { setLocalError('Approved amount must be positive and no greater than the requested amount.'); return } setLocalError(''); onApprove(amount, comment) }
  const doReject = () => { if (!comment.trim()) { setLocalError('A rejection comment is required.'); return } setLocalError(''); onReject(comment.trim()) }
  return <div className="detail-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}><aside className="detail-panel"><header className="detail-header"><div className="detail-id"><span className="claim-doc"><FileText size={17}/></span><span>CLM-{String(detail.id).padStart(4, '0')}</span><StatusBadge status={detail.status}/></div><button className="icon-button" onClick={onClose} aria-label="Close detail"><X size={19}/></button></header><div className="detail-scroll"><div className="detail-title-wrap"><h2>{detail.title}</h2><p>Submitted {detail.submitted_at ? timestamp(detail.submitted_at) : 'as a draft'}</p></div><div className="amount-summary"><span>Requested amount</span><strong>{money(detail.amount_paise)}</strong>{detail.approved_amount_paise !== null && <div className={`approved-inline ${detail.approved_amount_paise < detail.amount_paise ? 'partial-inline' : ''}`}><Check size={14}/>{money(detail.approved_amount_paise)} approved{detail.approved_amount_paise < detail.amount_paise && <b>Partial</b>}</div>}</div><div className="detail-info-grid"><Info label="Employee" value={detail.employee_name}/><Info label="Category" value={detail.category.toLowerCase()}/><Info label="Expense date" value={dateLabel(detail.expense_date)}/><Info label="Merchant" value={detail.merchant || 'Not provided'}/></div><div className="description-block"><h3>Expense description</h3><p>{detail.description}</p></div>{isApprover && detail.status === 'SUBMITTED' && <div className="review-box"><h3>Review this claim</h3><label className="form-field"><span>Approved amount</span><div className="money-input"><span>₹</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}/><button type="button" onClick={() => setAmount(detail.amount_rupees)}>Full amount</button></div><small>Lower than requested? This will be recorded as a partial approval.</small></label><label className="form-field"><span>{rejecting ? 'Rejection comment' : 'Comment'} {rejecting && <i>*</i>}</span><textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder={rejecting ? 'Explain why this claim is being rejected…' : 'Optional note for the employee…'}/></label>{localError && <div className="inline-error">{localError}</div>}<div className="review-actions"><button className="button button-danger" onClick={() => rejecting ? doReject() : setRejecting(true)} disabled={busy}>{rejecting ? 'Confirm rejection' : 'Reject'}</button><button className="button button-primary" onClick={doApprove} disabled={busy}><Check size={16}/> Approve</button>{rejecting && <button className="button button-plain" onClick={() => { setRejecting(false); setLocalError('') }}>Cancel</button>}</div></div>}{isApprover && detail.status === 'APPROVED' && <div className="paid-action"><div><strong>Ready to pay</strong><span>Mark this reimbursement as paid after processing.</span></div><button className="button button-primary" onClick={onPay} disabled={busy}><CircleDollarSign size={16}/> Mark as paid</button></div>}{detail.status === 'REJECTED' && detail.events.filter((event) => event.action === 'CLAIM_REJECTED').slice(-1).map((event) => <div className="rejection-note" key={event.id}><strong>Returned for correction</strong><p>{event.comment || 'No comment was provided.'}</p></div>)}<div className="history-heading"><div><h3>Claim history</h3><p>Every action recorded for this claim.</p></div><button className="icon-button" onClick={onRefresh} aria-label="Refresh history"><ArrowDownUp size={16}/></button></div><div className="timeline">{events.length === 0 ? <div className="timeline-empty">No history yet.</div> : events.map((event, index) => <div className="timeline-item" key={event.id}><span className={`timeline-marker ${index === events.length - 1 ? 'current' : ''}`}><span/></span><div className="timeline-content"><div className="timeline-action">{event.action.replace('CLAIM_', '').replaceAll('_', ' ').toLowerCase()}</div><p>{event.actor_id === user.id ? 'You' : users.find((actor) => actor.id === event.actor_id)?.name ?? `User ${event.actor_id}`}{event.from_status && event.to_status && <> · {statusLabels[event.from_status]} → {statusLabels[event.to_status]}</>}</p>{event.comment && <blockquote>{event.comment}</blockquote>}{event.approved_amount_paise !== null && event.approved_amount_paise !== undefined && <p className="event-amount">Approved {money(event.approved_amount_paise)}</p>}<time>{timestamp(event.created_at)}</time></div></div>)}</div></div><footer className="detail-footer">{user.role === 'EMPLOYEE' && detail.status === 'DRAFT' && <><button className="button button-plain danger-text" onClick={onDelete} disabled={busy}>Delete draft</button><button className="button button-plain" onClick={onEdit} disabled={busy}>Edit</button><button className="button button-primary" onClick={onSubmit} disabled={busy}>Submit for review <span>→</span></button></>}{user.role === 'EMPLOYEE' && detail.status === 'REJECTED' && <button className="button button-primary full-button" onClick={onEdit} disabled={busy}>Correct this claim <span>→</span></button>}</footer></aside></div>
}
function Info({ label, value }: { label: string; value: string }) { return <div className="detail-info"><span>{label}</span><strong>{value}</strong></div> }

export default App
