'use client'
import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { IconSidebarToggle, IconWorkflow, IconDashboard, IconUser, IconChevronDown, IconCheck, IconCompass, IconBook, IconCode, IconTrending, IconGlobe, IconVideo, IconEye, IconMicroscope, IconCommunity, IconOpportunity } from '@/components/Icons'
import { supabasePublic } from '@/lib/supabase'
import UserAvatar from '@/components/UserAvatar'
import { useCurrency } from '@/components/CurrencyToggle'
import { useTranslation } from '@/components/LanguageProvider'

const NAV_LINKS = [
  { labelKey: 'nav.explore',        href: '/explore',        Icon: IconCompass,     tour: 'explore' },
  { labelKey: 'nav.research',       href: '/research',       Icon: IconMicroscope },
  { labelKey: 'nav.chat',           href: '/chat',           Icon: IconWorkflow,    tour: 'chat' },
  { labelKey: 'nav.community',      href: '/community',      Icon: IconCommunity,   tour: 'community' },
  { labelKey: 'nav.opportunities',  href: '/opportunities',  Icon: IconOpportunity },
  { labelKey: 'nav.studydesk',      href: '/study',          Icon: IconBook,        tour: 'study' },
  { labelKey: 'nav.devtools',       href: '/devtools',       Icon: IconCode,        tour: 'devtools' },
  { labelKey: 'nav.reelpen',        href: '/reelpen',        Icon: IconVideo,       tour: 'reelpen' },
  { labelKey: 'nav.3dviewer',       href: '/3d',             Icon: IconEye },
]

// About, Blog, Admin links removed from sidebar — About & Blog are in the footer, Admin is via O.L.H.M.E.S in footer

// Pages that manage their own layout — no shared sidebar
const NO_SIDEBAR = ['/auth', '/', '/onboarding', '/chat']

// Pages where the sidebar is hidden (full-width landing pages)
const MINIMAL_ROUTES = []

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [user, setUser] = useState(null)
  const [currencyOpen, setCurrencyOpen] = useState(false)
  const pathname = usePathname() ?? ''
  const currencyDropdownRef = useRef(null)
  const sidebarRef = useRef(null)

  const isMinimal = MINIMAL_ROUTES.some(r => pathname.startsWith(r))
  const hideSidebar = pathname === '/' || pathname.startsWith('/auth') || pathname.startsWith('/onboarding') || pathname.startsWith('/chat')

  // Auth state — safe against Supabase initialization timing
  useEffect(() => {
    let mounted = true
    let subscription

    try {
      if (!supabasePublic?.auth) return
      supabasePublic.auth.getUser().then(({ data }) => {
        if (mounted) setUser(data?.user ?? null)
      }).catch(() => {})
      const { data } = supabasePublic.auth.onAuthStateChange((_event, session) => {
        if (mounted) setUser(session?.user ?? null)
      })
      subscription = data?.subscription
    } catch {
      // Supabase may not be initialized yet — safe to ignore
    }

    return () => {
      mounted = false
      subscription?.unsubscribe()
    }
  }, [])

  // Close mobile sidebar on route change
  useEffect(() => setMobileOpen(false), [pathname])

  // Close currency dropdown on click outside
  useEffect(() => {
    if (!currencyOpen) return
    function handleClick(e) {
      if (currencyDropdownRef.current && !currencyDropdownRef.current.contains(e.target)) {
        setCurrencyOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [currencyOpen])

  // Close currency dropdown on route change
  useEffect(() => setCurrencyOpen(false), [pathname])

  // Overlay onClick handles closing — no separate mousedown listener needed

  // Auth pages manage their own layout — render nothing
  if (hideSidebar) return null

  // Minimal pages (welcome, onboarding) — fixed top bar so it doesn't conflict with the row flex parent
  if (isMinimal) {
    return (
      <>
        {/* Fixed top navigation bar */}
        <nav className="fixed top-0 left-0 right-0 z-30 bg-[#0a0a0a]/80 backdrop-blur-md border-b border-[#141414]/60">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-12 sm:h-14 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="w-7 h-7 bg-[#dc2626] rounded-lg flex items-center justify-center">
                <svg width="14" height="14" viewBox="0 0 32 32" fill="none">
                  <path d="M16 4L6 24L16 18Z" fill="white" opacity="0.95" />
                  <path d="M16 4L26 24L16 18Z" fill="white" opacity="0.55" />
                  <rect x="6" y="26" width="20" height="3" rx="1.5" fill="white" opacity="0.3" />
                </svg>
              </div>
              <span className="font-bold text-[15px] tracking-tight">
                Ki<span className="text-red-500">vora</span>
              </span>
            </Link>

            {/* Desktop nav links */}
            <div className="hidden md:flex items-center gap-1">
              <NavLinks pathname={pathname} onClose={() => {}} minimal />
            </div>
          </div>
        </nav>

        {/* Mobile hamburger — scroll-away bar; hidden when sidebar is open */}
        {!mobileOpen && (
          <div className="lg:hidden shrink-0 w-full h-14 flex items-center px-4 bg-[#0a0a0a] border-b border-[#141414]/60">
            <button
              className="w-8 h-8 flex items-center justify-center text-[#525252] hover:text-[#e2e2e2] transition-colors"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <IconSidebarToggle size={20} />
            </button>
            <span className="ml-2.5 font-bold text-[15px] tracking-tight">
              Ki<span className="text-red-500">vora</span>
            </span>
          </div>
        )}

        {/* Mobile sidebar overlay */}
        {mobileOpen && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
        )}
        <aside
          ref={sidebarRef}
          className={`fixed lg:relative z-50 lg:z-auto top-0 left-0 h-full w-[84%] max-w-[400px] lg:w-64 bg-[#0c0c0c] ghost-enter-shadow-left flex flex-col transition-transform duration-200 ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <SidebarContent user={user} pathname={pathname} onClose={() => setMobileOpen(false)} currencyOpen={currencyOpen} setCurrencyOpen={setCurrencyOpen} currencyDropdownRef={currencyDropdownRef} />
        </aside>
      </>
    )
  }

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar — full height, always visible on desktop, slide-in on mobile */}
      <aside
        ref={sidebarRef}
        className={`fixed lg:relative z-50 lg:z-auto top-0 left-0 h-full w-[84%] max-w-[400px] lg:w-64 bg-[#0c0c0c] ghost-enter-shadow-left flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <SidebarContent user={user} pathname={pathname} onClose={() => setMobileOpen(false)} currencyOpen={currencyOpen} setCurrencyOpen={setCurrencyOpen} currencyDropdownRef={currencyDropdownRef} />
      </aside>

      {/* Mobile hamburger — full-width bar at the top on mobile; scrolls away
          with content. v5.30.34 — Responsive Branding: pages carry the red
          "Kivora" wordmark next to the hamburger (text on pages), while
          sidebars carry the icon-only K mark. Hidden while the drawer is
          open so the two never stack. */}
      {!mobileOpen && (
        <div className="lg:hidden shrink-0 w-full h-14 flex items-center px-4 bg-[#0a0a0a] border-b border-[#141414]/60">
          <button
            className="w-8 h-8 flex items-center justify-center text-[#525252] hover:text-[#e2e2e2] transition-colors"
            onClick={() => setMobileOpen(true)}
              aria-label="Open sidebar"
            >
              <IconSidebarToggle size={20} />
            </button>
          <span className="ml-2.5 font-bold text-[15px] tracking-tight text-white">
            Ki<span className="text-red-500">vora</span>
          </span>
        </div>
      )}
    </>
  )
}

/** Nav links using translations */
function NavLinks({ pathname, onClose, minimal, user }) {
  const { t } = useTranslation()
  const linkClass = (href) => {
    const active = href === '/' ? pathname === '/' : pathname.startsWith(href)
    // v5.57.3 — hover-only Research Red: nav rows default to the secondary
    // grey #737373 and only turn Research Red #F87171 (= red-400) while
    // hovered, over the existing subtle red-tinted bg-red-400/10. Explore
    // also loses its route-active red: on /explore it reads as a normal
    // grey row unless hovered. All other active states keep
    // bg-red-400/10 text-red-400 byte-identical.
    const isActive = href === '/explore' ? false : active
    if (minimal) {
      return `flex items-center gap-1.5 px-4 py-3 rounded-none text-sm font-medium transition-colors ${
        isActive ? 'bg-red-400/10 text-red-400' : 'text-[#737373] hover:text-red-400 hover:bg-red-400/10'
      }`
    }
    return `flex items-center gap-2.5 px-4 py-2 rounded-none text-sm font-medium transition-colors ${
      isActive ? 'bg-red-400/10 text-red-400' : 'text-[#737373] hover:text-red-400 hover:bg-red-400/10'
    }`
  }

  return NAV_LINKS.map(({ labelKey, href, Icon, tour }) => {
    // Community link only visible for logged-in users
    if (href === '/community' && !user) return null
    return (
      <Link
        key={href}
        href={href}
        className={linkClass(href)}
        onClick={onClose}
        data-tour={tour ? `nav-${tour}` : undefined}
      >
        <Icon size={minimal ? 16 : 20} className={minimal ? '' : 'shrink-0'} />
        {t(labelKey)}
      </Link>
    )
  })
}

/** Shared sidebar content — used by both the main sidebar and the mobile overlay on minimal pages */
function SidebarContent({ user, pathname, onClose, currencyOpen, setCurrencyOpen, currencyDropdownRef }) {
  const { t } = useTranslation()
  const displayName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || ''
  const initials = displayName.slice(0, 2).toUpperCase()

  function isActive(href) {
    if (href === '/') return pathname === '/'
    return pathname.startsWith(href)
  }

  return (
    <>
      {/* ── v5.30.34 — Responsive Branding (text on pages, icon-only in
          sidebars): the drawer carries the red K mark alone, sized 32px so
          it reads instantly as Kivora; the wordmark moved to the page top
          bars. ── */}
      {/* v5.56 — h-14 / w-6 h-6, same geometry as the chat sidebar header
          so the drawer's first link stays Y-aligned with its Explore link */}
      <div className="h-14 px-3 shrink-0 flex items-center justify-between">
        <div className="flex items-center justify-between">
          <Link href="/research" className="flex items-center" onClick={onClose} title="Kivora" aria-label="Kivora research">
            <span className="w-6 h-6 bg-[#dc2626] rounded-lg flex items-center justify-center shrink-0">
              <svg width="12" height="12" viewBox="0 0 32 32" fill="none">
                <path d="M16 4L6 24L16 18Z" fill="white" opacity="0.95" />
                <path d="M16 4L26 24L16 18Z" fill="white" opacity="0.55" />
                <rect x="6" y="26" width="20" height="3" rx="1.5" fill="white" opacity="0.3" />
              </svg>
            </span>
          </Link>
          {/* v5.30.21 — the sidebar's X (close) button removed per product
              decision: the overlay tap and route changes close the drawer */}
        </div>
      </div>

      {/* ── Nav links ── */}
      <div className="flex-1 overflow-y-auto overscroll-behavior-contain min-h-0">
        <div className="space-y-0.5">
          <NavLinks pathname={pathname} onClose={onClose} user={user} />
        </div>
      </div>

      {/* ── Language switcher + Currency toggle ── */}
      <div className="pb-1.5 shrink-0 space-y-0.5">
        <InlineCurrencyToggle
          open={currencyOpen}
          setOpen={setCurrencyOpen}
          dropdownRef={currencyDropdownRef}
        />
        <InlineLanguageSwitcher />
      </div>

      {/* ── Auth section — pinned to bottom ── */}
      <div className="py-2.5 border-t border-[#181818] space-y-1 shrink-0">
        {user && (
          <Link
            href="/dashboard"
            className={`flex items-center gap-2 px-4 py-2 rounded-none text-sm transition-colors font-medium ${
              isActive('/dashboard')
                ? 'bg-red-400/10 text-red-400'
                : 'text-[#737373] hover:text-red-400 hover:bg-red-400/10'
            }`}
            onClick={onClose}
          >
            <IconDashboard size={20} />
            {t('nav.dashboard')}
          </Link>
        )}

        {user ? (
          <Link
            href="/profile"
            data-tour="nav-profile"
            className={`flex items-center gap-2 px-4 py-3 rounded-none transition-colors ${
              isActive('/profile')
                ? 'bg-[#1a1a1a]'
                : 'hover:bg-[#1a1a1a]'
            }`}
            onClick={onClose}
          >
            <UserAvatar user={user} size={28} />
          </Link>
        ) : (
          <Link
            href="/auth"
            className="flex items-center justify-center gap-1.5 bg-[#dc2626] hover:bg-red-700 text-white text-sm py-2 rounded-lg transition-colors font-semibold"
            onClick={onClose}
          >
            <IconUser size={20} />
            {t('nav.signin')}
          </Link>
        )}
      </div>
    </>
  )
}

/** Inline currency toggle used in the sidebar */
function InlineCurrencyToggle({ open, setOpen, dropdownRef }) {
  const { currency, selectCurrency, currencies } = useCurrency()

  return (
    <div ref={dropdownRef} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-4 py-2 rounded-none text-sm text-[#737373] hover:text-white hover:bg-[#161616] transition-colors font-medium"
      >
        <span className="font-sans text-sm font-medium">{currency.symbol}</span>
        <span>{currency.code}</span>
        <IconChevronDown size={12} className={`ml-auto transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute bottom-full left-0 mb-1 w-full bg-[#141414] border border-[#262626] rounded-xl overflow-hidden shadow-2xl animate-scale-in z-50">
          <div className="py-1">
            {currencies.map(c => (
              <button
                key={c.code}
                onClick={() => { selectCurrency(c); setOpen(false) }}
                className={`w-full flex items-center justify-between px-4 py-3 text-sm hover:bg-[#1a1a1a] transition-colors ${
                  currency.code === c.code ? 'text-red-400' : 'text-[#737373] hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono w-8">{c.code}</span>
                  <span className="text-[#404040]">{c.symbol}</span>
                </div>
                {currency.code === c.code && <IconCheck size={12} className="text-red-400" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Language switcher for the sidebar */
function InlineLanguageSwitcher() {
  const { lang, setLang, languages } = useTranslation()
  const [open, setOpen] = useState(false)
  const dropdownRef = useRef(null)

  useEffect(() => {
    if (!open) return
    function handleClick(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  const currentLang = languages.find(l => l.code === lang) || languages[0]

  return (
    <div ref={dropdownRef} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-4 py-2 rounded-none text-sm text-[#737373] hover:text-white hover:bg-[#161616] transition-colors font-medium"
      >
        <IconGlobe size={14} className="shrink-0" />
        <span>{currentLang.nativeLabel}</span>
        <IconChevronDown size={12} className={`ml-auto transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute bottom-full left-0 mb-1 w-full bg-[#141414] border border-[#262626] rounded-xl overflow-hidden shadow-2xl animate-scale-in z-50">
          <div className="py-1">
            {languages.map(l => (
              <button
                key={l.code}
                onClick={() => { setLang(l.code); setOpen(false) }}
                className={`w-full flex items-center justify-between px-4 py-3 text-sm hover:bg-[#1a1a1a] transition-colors ${
                  lang === l.code ? 'text-red-400' : 'text-[#737373] hover:text-white'
                }`}
              >
                <span>{l.nativeLabel}</span>
                {lang === l.code && <IconCheck size={12} className="text-red-400" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
