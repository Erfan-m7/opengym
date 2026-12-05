import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'

// Shared Peak styles (owned by the engine slice) load right after the design system. The
// glob keeps the build working while that file does not exist yet.
import.meta.glob('./styles/peak.css', { eager: true })

createRoot(document.getElementById('root')).render(
  <StrictMode><App /></StrictMode>
)

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {})
}
