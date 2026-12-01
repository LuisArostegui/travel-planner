import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { strings } from '../shared/strings'
import { ui } from '../shared/ui'
import { OfflineNotice } from './OfflineNotice'
import { SessionExpiredNotice } from './SessionExpiredNotice'
import { UpdatePrompt } from './UpdatePrompt'

function RouteMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className="size-8">
      <rect width="32" height="32" rx="8" className="fill-abismo" />
      <path d="M10 6v20" className="stroke-niebla" strokeWidth="3" strokeLinecap="round" />
      <circle cx="10" cy="11" r="4" className="fill-senal stroke-niebla" strokeWidth="2" />
      <circle cx="10" cy="22" r="3" className="fill-niebla" />
      <path
        d="M16 11h8M16 22h6"
        className="stroke-niebla"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * Common layout: skip link, header with global navigation (logo to My trips, "Nuevo viaje")
 * and the routed page. On navigation, scroll resets and focus moves to the new page.
 */
export function AppLayout() {
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const isFirstRender = useRef(true)

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    window.scrollTo(0, 0)
    const main = mainRef.current
    const heading = main?.querySelector('h1')
    ;(heading ?? main)?.focus()
  }, [pathname])

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-20 rounded-xl bg-papel px-4 py-3 font-bold focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {strings.skipToContent}
      </a>
      <header className="border-b border-grava bg-papel">
        <nav aria-label={strings.nav.label} className={`${ui.page} flex h-16 items-center gap-4`}>
          <Link
            to="/"
            aria-label={strings.nav.home}
            className="-ml-1 flex min-h-11 items-center gap-2 rounded-lg px-1"
          >
            <RouteMark />
            <span className="font-display text-day">{strings.appName}</span>
          </Link>
          <NavLink
            to="/trips/new"
            className={`${ui.primaryAction} ml-auto hidden md:inline-flex aria-[current=page]:bg-senal-clara aria-[current=page]:text-abismo`}
          >
            {strings.nav.newTrip}
          </NavLink>
        </nav>
      </header>
      <div className={ui.page}>
        <OfflineNotice />
        <SessionExpiredNotice />
        <UpdatePrompt />
      </div>
      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className={`${ui.page} flex-1 pt-6 pb-28 focus-visible:shadow-none focus-visible:outline-none md:pt-12 md:pb-16`}
      >
        <Outlet />
      </main>
    </div>
  )
}
