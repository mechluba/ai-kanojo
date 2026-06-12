import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import '../index.css'
import './MemoryLab.css'
import { MemoryLab } from './MemoryLab'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MemoryLab />
  </StrictMode>,
)
