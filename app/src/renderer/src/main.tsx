import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.scss'
import { App } from './App'
import { AppDataProvider } from './data/AppData'
import { Gate } from './components/Gate'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Gate>
      {(user, lock) => (
        <AppDataProvider key={user}>
          <App user={user} onLock={lock} />
        </AppDataProvider>
      )}
    </Gate>
  </StrictMode>
)
