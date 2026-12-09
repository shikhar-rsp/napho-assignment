import React from 'react'
import ReactDOM from 'react-dom/client'
import './style.css'

function App() {
  return (
    <main className="placeholder">
      <p className="eyebrow">NAPHO · REIMBURSEMENTS</p>
      <h1>Project foundation is ready</h1>
      <p>The employee and approver workspace will be built in the next phase.</p>
    </main>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
