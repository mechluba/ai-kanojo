import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import '../index.css'
import './CompanionLab.css'
import { CompanionLab } from './CompanionLab'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CompanionLab />
  </StrictMode>,
)
