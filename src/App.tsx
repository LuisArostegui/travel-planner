import { strings } from './shared/strings'

export function App() {
  return (
    <main>
      <p>{strings.appName}</p>
      <h1>{strings.home.title}</h1>
      <p>{strings.home.intro}</p>
    </main>
  )
}
