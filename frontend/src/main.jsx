import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './services/monitoring'
import App from './App.jsx'

// Remove drafts created by the previous short-lived browser-storage feature.
try {
  for (const key of ['iqas-registration-draft', 'iqas-assessor-assessor_training-draft', 'iqas-assessor-induction-draft']) {
    localStorage.removeItem(key)
  }
} catch {
  // Storage can be unavailable in hardened browsers; registration still works without it.
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
