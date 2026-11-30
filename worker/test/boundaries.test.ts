import { ESLint } from 'eslint'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const eslint = new ESLint({ cwd: repoRoot })

describe('folder boundaries', () => {
  it('worker/ cannot import app code', async () => {
    const [result] = await eslint.lintText(
      "import { strings } from '../src/shared/strings'\nexport const x = strings\n",
      { filePath: 'worker/index.ts' },
    )
    // ESLint prefixes pattern messages with the restricted import, so match the suffix.
    expect(result?.messages.map((m) => m.message)).toContainEqual(
      expect.stringContaining('worker/ may import only src/domain (docs/architecture.md).'),
    )
  })

  it('worker/ may import src/domain', async () => {
    const [result] = await eslint.lintText(
      "import { tripSchema } from '../src/domain/index.ts'\nexport const x = tripSchema\n",
      { filePath: 'worker/index.ts' },
    )
    expect(result?.messages.filter((m) => m.ruleId === 'no-restricted-imports')).toEqual([])
  })

  it('src/ cannot import worker code', async () => {
    const [result] = await eslint.lintText(
      "import { resolveAccount } from '../../worker/auth.ts'\nexport const x = resolveAccount\n",
      { filePath: 'src/app/App.tsx' },
    )
    expect(result?.messages.some((m) => m.ruleId === 'no-restricted-imports')).toBe(true)
  })

  it('src/persistence cannot import worker code', async () => {
    const [result] = await eslint.lintText(
      "import { resolveAccount } from '../../worker/auth.ts'\nexport const x = resolveAccount\n",
      { filePath: 'src/persistence/TripRepository.ts' },
    )
    expect(result?.messages.some((m) => m.ruleId === 'no-restricted-imports')).toBe(true)
  })
})
