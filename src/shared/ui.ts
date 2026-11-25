/** Shared class lists for controls, built only from design tokens. */
export const ui = {
  /**
   * Primary action: navy, 52 px tall (design foundations: primary action height).
   * Display is left to the caller (`inline-flex`, `flex`, `hidden md:inline-flex`), so
   * responsive visibility never fights a display utility in this list.
   */
  primaryAction:
    'min-h-13 items-center justify-center gap-2 rounded-xl bg-abismo px-6 font-bold text-papel',
  /** Secondary control: 44 px minimum touch target. */
  secondaryAction:
    'inline-flex min-h-11 items-center gap-2 rounded-xl px-3 font-bold text-abismo underline-offset-4 hover:underline',
  /** Text input, select or textarea: 44 px target, 2 px border, thicker alert border when invalid. */
  field:
    'block min-h-11 w-full min-w-0 rounded-xl border-2 border-grava bg-papel px-3 text-body placeholder:text-pizarra aria-invalid:border-3 aria-invalid:border-alerta',
  page: 'mx-auto w-full max-w-page px-4 md:px-6',
} as const
