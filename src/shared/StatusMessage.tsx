import type { ReactNode } from 'react'

/** Polite live region for loading states, so screen readers hear the change. */
export function LoadingMessage({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="py-12 text-meta text-pizarra">
      {children}
    </p>
  )
}

/** Error panel: icon, title and text, never color alone (D-45). */
export function ErrorMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div
      role="alert"
      className="my-8 flex gap-3 rounded-xl border-l-4 border-alerta bg-alerta-clara p-4 text-alerta"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 size-5 shrink-0 fill-current">
        <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm-.9 4.5h1.8v5.5H9.1V6Zm0 7h1.8v1.8H9.1V13Z" />
      </svg>
      <div>
        <p className="font-bold">{title}</p>
        <p>{children}</p>
      </div>
    </div>
  )
}
