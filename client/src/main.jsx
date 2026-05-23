import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import HtmlPreview from './components/HtmlPreview.jsx'

const path = window.location.pathname;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {path.startsWith('/preview') ? <HtmlPreview /> : <App />}
  </StrictMode>,
)
