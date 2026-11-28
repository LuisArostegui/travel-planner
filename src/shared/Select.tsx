import type { ComponentProps } from 'react'

/**
 * Native `<select>` with its own chevron. The browser arrow sits flush against the right
 * border and ignores padding in some engines, so it is removed (`appearance-none`) and a
 * chevron is drawn inside the padding instead: its visible stroke sits 12 px from the border
 * and the text keeps an 8 px gap. The reserved space stays small (28 px), so enlarged text
 * on a phone is not clipped. `className` styles the select itself;
 * `wrapperClassName` takes outer spacing, so the chevron stays centred on the control.
 */
export function Select({
  className = '',
  wrapperClassName = '',
  children,
  ...props
}: ComponentProps<'select'> & { wrapperClassName?: string }) {
  return (
    <div className={`relative ${wrapperClassName}`}>
      <select {...props} className={`${className} appearance-none pr-7`}>
        {children}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="pointer-events-none absolute inset-y-0 right-2 my-auto size-4 fill-none stroke-abismo stroke-3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </div>
  )
}
