import { ShieldCheck } from 'lucide-react'
import type { User } from '../../api/types'
import { Avatar } from '../../components/ui/Avatar'

interface DemoLoginProps {
  users: User[]
  loading: boolean
  busy: boolean
  error: string
  onChoose: (user: User) => void
}

export function DemoLogin({ users, loading, busy, error, onChoose }: DemoLoginProps) {
  return (
    <main className="login-shell">
      <div className="login-brand">
        <span className="brand-mark">n</span> napho<span className="brand-dot">.</span>
      </div>

      <section className="login-card" aria-labelledby="login-title">
        <div className="login-symbol"><ShieldCheck size={22} /></div>
        <div className="eyebrow">NAPHO FINANCE</div>
        <h1 id="login-title">Welcome to your workspace</h1>
        <p>Choose a demo account to continue. Your view will be tailored to your role.</p>

        {error && <div className="alert-error" role="alert">{error}</div>}

        <div className="demo-users" aria-busy={loading || busy}>
          {loading ? (
            <div className="loading-line">Loading demo accounts…</div>
          ) : (
            users.map((user) => (
              <button
                className="demo-user"
                key={user.id}
                disabled={busy}
                onClick={() => onChoose(user)}
              >
                <Avatar name={user.name} large />
                <span>
                  <strong>{user.name}</strong>
                  <small>
                    {user.role === 'EMPLOYEE' ? 'Employee account' : 'Approver account'} · {user.email}
                  </small>
                </span>
                <span className="demo-arrow">{busy ? '…' : '→'}</span>
              </button>
            ))
          )}
        </div>

        <div className="login-note"><span /> Demo access · No password required</div>
      </section>

      <footer>
        © {new Date().getFullYear()} Napho Finance <span>·</span> Reimbursement management
      </footer>
    </main>
  )
}
