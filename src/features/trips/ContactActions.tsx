import { useId } from 'react'
import { emailHref, phoneLinks } from '../../domain'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useOnlineStatus } from '../../shared/useOnlineStatus'
import { useCopyText } from './useCopyText'

const copy = strings.contactActions
const action = `${ui.secondaryAction} border-2 border-grava`

/** Phone of a stay or contact: the number, "Llamar" (`tel:`), "WhatsApp" and "Copiar teléfono". */
export function PhoneActions({
  phone,
  announce,
}: {
  phone: string
  announce: (text: string) => void
}) {
  const numberId = useId()
  const offlineId = useId()
  const online = useOnlineStatus()
  const { tel, whatsApp } = phoneLinks(phone)
  const { note, copyText } = useCopyText(announce)
  return (
    <div className="flex flex-col gap-2">
      <p id={numberId} className="font-bold tabular-nums">
        {phone}
      </p>
      <div className="flex flex-wrap gap-2">
        <a href={tel} aria-describedby={numberId} className={action}>
          {copy.call}
        </a>
        {whatsApp && (
          <a
            href={whatsApp}
            target="_blank"
            rel="noopener noreferrer"
            aria-describedby={online ? numberId : `${numberId} ${offlineId}`}
            className={action}
          >
            {copy.whatsApp} <span className="sr-only">{strings.newTab}</span>
          </a>
        )}
        <button
          type="button"
          aria-describedby={numberId}
          onClick={() => void copyText(phone, copy.phoneCopied, copy.copyFailed)}
          className={action}
        >
          {copy.copyPhone}
        </button>
      </div>
      {whatsApp && !online && (
        <p id={offlineId} className="text-meta text-pizarra">
          {strings.offline.whatsAppNeedsConnection}
        </p>
      )}
      {note && (
        <p aria-hidden="true" className="text-meta text-pizarra">
          {note}
        </p>
      )}
    </div>
  )
}

/** Email of a contact: the address, "Correo" (`mailto:`) and "Copiar correo". */
export function EmailActions({
  email,
  announce,
}: {
  email: string
  announce: (text: string) => void
}) {
  const addressId = useId()
  const { note, copyText } = useCopyText(announce)
  return (
    <div className="flex flex-col gap-2">
      <p id={addressId} className="font-bold wrap-anywhere">
        {email}
      </p>
      <div className="flex flex-wrap gap-2">
        <a href={emailHref(email)} aria-describedby={addressId} className={action}>
          {copy.email}
        </a>
        <button
          type="button"
          aria-describedby={addressId}
          onClick={() => void copyText(email, copy.emailCopied, copy.copyFailed)}
          className={action}
        >
          {copy.copyEmail}
        </button>
      </div>
      {note && (
        <p aria-hidden="true" className="text-meta text-pizarra">
          {note}
        </p>
      )}
    </div>
  )
}
