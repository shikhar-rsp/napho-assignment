import { useState, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { User } from '../../api/types'
import { Avatar } from '../ui/Avatar'

export type WorkspaceTab = 'overview' | 'claims' | 'review'

interface AppShellProps {
  user: User
  users: User[]
  activeTab: WorkspaceTab
  pageTitle: string
  pendingCount: number
  switchingUser: boolean
  onNavigate: (tab: WorkspaceTab) => void
  onSwitchAccount: (user: User) => void
  onSignOut: () => void
  children: ReactNode
}

export function AppShell({
  user,
  users,
  activeTab,
  pageTitle,
  pendingCount,
  switchingUser,
  onNavigate,
  onSwitchAccount,
  onSignOut,
  children,
}: AppShellProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const isEmployee = user.role === 'EMPLOYEE'

  const navigate = (tab: WorkspaceTab) => {
    onNavigate(tab)
    setMobileMenuOpen(false)
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'is-open' : ''}`}>
        <div className="brand">
          <span className="brand-mark">n</span>
          <span>napho<span className="brand-dot">.</span></span>
          <button
            className="icon-button mobile-close"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Workspace navigation">
          <button
            className={`nav-item ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => navigate('overview')}
          >
            <LayoutDashboard size={18} /> Overview
          </button>
          <button
            className={`nav-item ${activeTab !== 'overview' ? 'active' : ''}`}
            onClick={() => navigate(isEmployee ? 'claims' : 'review')}
          >
            <FileText size={18} /> {isEmployee ? 'My claims' : 'Claims to review'}
            {!isEmployee && pendingCount > 0 && <span className="nav-count">{pendingCount}</span>}
          </button>
        </nav>
        <div className="sidebar-spacer" />
        <div className="help-card">
          <div className="help-icon"><ShieldCheck size={16} /></div>
          <strong>Expense guidance</strong>
          <p>For policy questions, contact your finance administrator.</p>
        </div>
        <div className="sidebar-foot">NAPHO FINANCE <span>·</span> 2026</div>
      </aside>

      {mobileMenuOpen && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={19} />
            </button>
            <span className="breadcrumb">Workspace</span>
            <span className="crumb-slash">/</span>
            <span className="breadcrumb-current">{pageTitle}</span>
          </div>
          <div className="topbar-actions">
            <div className="account-wrap">
              <button
                className="account-button"
                onClick={() => setAccountMenuOpen((open) => !open)}
                disabled={switchingUser}
                aria-expanded={accountMenuOpen}
              >
                <Avatar name={user.name} />
                <span className="account-copy">
                  <strong>{user.name}</strong>
                  <small>{isEmployee ? 'Employee' : 'Approver'}</small>
                </span>
                <ChevronDown size={15} />
              </button>
              {accountMenuOpen && (
                <div className="account-menu">
                  <div className="account-menu-title">Switch demo account</div>
                  {users.map((option) => (
                    <button
                      key={option.id}
                      disabled={switchingUser}
                      onClick={() => {
                        setAccountMenuOpen(false)
                        onSwitchAccount(option)
                      }}
                    >
                      <Avatar name={option.name} />
                      <span>
                        <b>{option.name}</b>
                        <small>{option.role === 'EMPLOYEE' ? 'Employee' : 'Approver'}</small>
                      </span>
                      {option.id === user.id && <Check size={15} className="selected-check" />}
                    </button>
                  ))}
                  <div className="menu-separator" />
                  <button
                    className="logout-item"
                    disabled={switchingUser}
                    onClick={onSignOut}
                  >
                    <LogOut size={16} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {children}
      </main>
    </div>
  )
}
