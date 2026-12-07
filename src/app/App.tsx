import { ControlPage } from '../pages/ControlPage'
import { DisplayPage } from '../pages/DisplayPage'

function currentPath(): string {
  return window.location.pathname.replace(/\/+$/, '')
}

export default function App() {
  return currentPath().endsWith('/display') ? <DisplayPage /> : <ControlPage />
}
