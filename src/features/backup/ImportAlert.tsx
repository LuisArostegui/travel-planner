import type { Ref } from 'react'
import { AlertIcon } from '../../shared/StatusMessage'

/**
 * A one-message error panel (icon and text, never colour alone). `ref` and `tabIndex` let the
 * page move focus to it after a rejected file; inside the dialog it stays where it is.
 */
export function ImportAlert({
  children,
  title,
  focusRef,
  className = '',
}: {
  children: string
  title?: string
  focusRef?: Ref<HTMLDivElement>
  className?: string
}) {
  return (
    <div
      ref={focusRef}
      role="alert"
      tabIndex={focusRef ? -1 : undefined}
      className={`${className} flex gap-3 rounded-xl border-l-4 border-alerta bg-alerta-clara p-4 text-alerta`}
    >
      <AlertIcon />
      <div className="min-w-0">
        {title && <p className="font-bold wrap-anywhere">{title}</p>}
        {children && <p className="wrap-anywhere">{children}</p>}
      </div>
    </div>
  )
}
