import { useState } from 'react'

/**
 * Copies `text` and announces the result; on failure the text itself is shown so it can be
 * copied by hand (as "Copiar código", D-69). Returns the note to show next to the button.
 */
export function useCopyText(announce: (text: string) => void) {
  const [note, setNote] = useState('')
  async function copyText(text: string, done: string, failed: (text: string) => string) {
    let message: string
    try {
      await navigator.clipboard.writeText(text)
      message = done
    } catch {
      message = failed(text)
    }
    announce(message)
    setNote(message)
  }
  return { note, copyText }
}
