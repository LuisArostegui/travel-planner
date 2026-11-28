import type { ComponentProps } from 'react'

/**
 * Native `<select>` with its own chevron. The browser arrow sits flush against the right
 * border and ignores padding in some engines, so it is removed (`appearance-none`) and a
 * chevron is drawn inside the padding instead. `className` styles the select itself;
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
      <select {...props} className={`${className} appearance-none pr-11`}>
        {children}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="pointer-events-none absolute inset-y-0 right-4 my-auto size-5 fill-none stroke-abismo stroke-2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </div>
  )
}
