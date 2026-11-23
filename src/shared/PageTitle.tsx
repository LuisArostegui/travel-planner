import { useEffect, useRef, type ReactNode } from 'react'

interface PageTitleProps {
  children: ReactNode
  className?: string
}

/**
 * The page's single `h1`. After a navigation the layout focuses `main`; when the heading
 * appears (possibly after loading), it takes focus from there so screen readers announce
 * the new page and keyboard users continue from the top of it. The heading is not
 * interactive, so it shows no focus ring; the next Tab stop shows the usual one.
 */
export function PageTitle({ children, className }: PageTitleProps) {
  const ref = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const heading = ref.current
    if (heading && document.activeElement === heading.closest('main')) {
      heading.focus()
    }
  }, [])

  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className={`focus-visible:shadow-none focus-visible:outline-none ${className ?? ''}`}
    >
      {children}
    </h1>
  )
}
