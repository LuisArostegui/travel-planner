import { useEffect } from 'react'
import { strings } from './strings'

export function useDocumentTitle(page?: string) {
  useEffect(() => {
    document.title = strings.documentTitle(page)
  }, [page])
}
