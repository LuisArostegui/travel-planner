import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './index.css'
import { browserKeyValueStore, createSyncSession } from './persistence'

const container = document.getElementById('root')
if (!container) {
  throw new Error('Root element #root not found')
}

const session = createSyncSession({
  fetch: window.fetch.bind(window),
  store: browserKeyValueStore(),
})

createRoot(container).render(
  <StrictMode>
    <App
      repository={session.repository}
      sync={{ status: session.status, localImport: session.localImport }}
    />
  </StrictMode>,
)
