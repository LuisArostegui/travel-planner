/** Saves `text` as a JSON file through a temporary link, then frees the object URL once the browser has taken it. */
export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  // Some browsers resolve the blob URL after click() returns: revoking at once can save nothing.
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 0)
}
