import { ControlPage } from '../pages/ControlPage'
import { DisplayPage } from '../pages/DisplayPage'
import { isDisplayRoute } from '../platform/route'

export default function App() {
  return isDisplayRoute() ? <DisplayPage /> : <ControlPage />
}
