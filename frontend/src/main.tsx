import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './app/App'
import './styles/base.css'
import './styles/layout.css'
import './styles/dashboard.css'
import './styles/claims.css'
import './styles/auth.css'
import './styles/overlays.css'
import './styles/responsive.css'

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
