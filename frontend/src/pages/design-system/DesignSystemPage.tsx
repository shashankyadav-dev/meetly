import { Components } from './Components'
import { Foundations } from './Foundations'
import { Pickers } from './Pickers'

export default function DesignSystemPage() {
  return (
    <div id="design-system" className="space-y-section">
      <header>
        <h1 className="text-display font-semibold">Design system</h1>
        <p className="mt-3 max-w-prose text-ink-secondary">
          The tokens and components every Meetly screen is built from.
        </p>
      </header>
      <Foundations />
      <Components />
      <Pickers />
    </div>
  )
}
