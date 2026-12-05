import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The design system loads before the app, so the styles each view imports come later in the
// cascade and can refine it.
import './index.css'
import './styles/peak.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode><App /></StrictMode>
)

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {})
}
