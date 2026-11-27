import type { Ref } from 'react'
import { AlertIcon } from '../../shared/StatusMessage'

/**
 * A one-message error panel (icon and text, never colour alone). `ref` and `tabIndex` let the
 * page move focus to it after a rejected file; inside the dialog it stays where it is.
 */
export function ImportAlert({
  children,
  focusRef,
  className = '',
}: {
  children: string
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
      <p className="wrap-anywhere">{children}</p>
    </div>
  )
}
