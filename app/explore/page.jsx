'use client'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useCurrency } from '@/components/CurrencyToggle'
import { useTranslation } from '@/components/LanguageProvider'
import { authFetch } from '@/lib/authFetch'
import {
  IconMoney, IconRobot, IconVideo, IconShop, IconWrite, IconCode,
  IconChat, IconSearch, IconFlame, IconTrending, IconArrowRight,
  IconLightning, IconTool, IconSpinner, IconGlobe, IconEye
} from '@/components/Icons'
import ThinkingState, { STAGE_CONFIGS } from '@/components/ThinkingState'
import NoticeCard from '@/components/NoticeCard'
import OutputMenu from '@/components/OutputMenu'

const PILL_KEYS = [
  { key: 'make_money',  Icon: IconMoney,  query: 'make money with AI automation 2024' },
  { key: 'ai_business', Icon: IconRobot,  query: 'start an AI-powered business from scratch' },
  { key: 'youtube',     Icon: IconVideo,  query: 'faceless YouTube channel automation with AI' },
  { key: 'ecommerce',   Icon: IconShop,   query: 'dropshipping store that runs itself with AI' },
  { key: 'content',     Icon: IconWrite,  query: 'AI content agency build and run' },
  { key: 'dev_tools',   Icon: IconCode,   href: '/devtools' },
  { key: 'ask',         Icon: IconChat,   href: '/chat' },
]

const SUGGESTIONS = [
  'How to build a WhatsApp bot business',
  'Faceless YouTube empire with ElevenLabs',
  'Sell automation workflows on Gumroad',
  'Build a micro-SaaS in a weekend',
  'AI content agency for 20 clients',
  'Affiliate blog with Claude writing',
]

// v5.38.0 — plain-text snapshot of an explore card for the shared
// OutputMenu Copy row (the same menu card the opportunity card uses).
function exploreCardAsText(card) {
  const title = card.result?.title || card.query || ''
  const tags = (card.result?.tags || []).join(', ')
  return [title, tags].filter(Boolean).join('\n')
}

// NoticeCard titles per error kind — i18n key home.err.<kind> overrides
// these English fallbacks when the locale file carries a translation.
const ERROR_TITLES = {
  credits: 'Out of credits',
  rate: 'Too many requests',
  engine: 'Engine at capacity',
  network: 'Connection problem',
  generic: 'Could not explore',
}

export default function HomePage() {
  const router = useRouter()
  const { format } = useCurrency()
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [trending, setTrending] = useState([])
  const [cards, setCards] = useState([])
  const [loading, setLoading] = useState(false)
  const [stats, setStats] = useState({ total: 0, views: 0 })
  const [suggestionIndex, setSuggestionIndex] = useState(0)
  const [displayText, setDisplayText] = useState('')
  const [dataLoading, setDataLoading] = useState(true)
  // v5.18 — errors surface in the NoticeCard (the same card design as the
  // delete confirmation). searchErrorKind picks the card's title so the
  // exact server message ("You are out of credits for this period.") sits
  // inside the card users already love.
  const [searchError, setSearchError] = useState('')
  const [searchErrorKind, setSearchErrorKind] = useState('generic')
  const inputRef = useRef(null)

  useEffect(() => { loadData() }, [])

  useEffect(() => {
    const suggestion = SUGGESTIONS[suggestionIndex]
    let i = 0
    setDisplayText('')
    const interval = setInterval(() => {
      if (i <= suggestion.length) { setDisplayText(suggestion.slice(0, i)); i++ }
      else { clearInterval(interval); setTimeout(() => setSuggestionIndex(p => (p + 1) % SUGGESTIONS.length), 2500) }
    }, 42)
    return () => clearInterval(interval)
  }, [suggestionIndex])

  async function loadData() {
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/explore_cache?select=slug,query,result,views&order=views.desc&limit=12`,
        { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}` } }
      )
      const data = await res.json()
      if (Array.isArray(data) && data.length > 0) {
        setTrending(data.slice(0, 5))
        setCards(data.slice(0, 6))
        setStats({ total: data.length, views: data.reduce((s, d) => s + (d.views || 0), 0) })
      }
    } catch (_) {}
    setDataLoading(false)
  }

  async function handleSearch(searchQuery) {
    const q = (searchQuery || query).trim()
    if (!q || loading) return
    setLoading(true)
    setSearchError('')
    setSearchErrorKind('generic')
    try {
      const res = await authFetch('/api/explore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q })
      })
      const data = await res.json().catch(() => ({}))
      if (data.slug) {
        router.push(`/explore/${data.slug}`)
      } else {
        // The API failed — tell the user instead of silently doing nothing.
        // 402/403 are credit/plan gates and the server sends a specific,
        // friendly reason — surface it verbatim. The generic "engine at
        // capacity" copy is reserved for real 5xx engine failures; mapping
        // 402 onto it previously masked "out of credits" as an outage.
        const friendly = res.status === 429
          ? (data.error || 'Too many requests. Please slow down and try again shortly.')
          : res.status === 402 || res.status === 403
            ? (data.error || 'This feature needs more credits or a plan upgrade.')
            : res.status >= 500
              ? 'Our generation engine is temporarily out of capacity. Please try again in a few minutes.'
              : (data.error || `Could not generate this exploration (${res.status}). Please try again.`)
        setSearchError(friendly)
        setSearchErrorKind(
          res.status === 429 ? 'rate'
            : res.status === 402 || res.status === 403 ? 'credits'
              : res.status >= 500 ? 'engine'
                : 'generic'
        )
      }
    } catch (_) {
      setSearchError('Network error. Please check your connection and try again.')
      setSearchErrorKind('network')
    }
    setLoading(false)
  }

  return (
    <main className="min-h-screen bg-[#0a0a0a]">
      <section className="relative max-w-5xl mx-auto px-4 sm:px-6 pt-16 sm:pt-20 pb-12 sm:pb-16 text-center">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[320px] sm:w-[480px] h-64 bg-red-600/[0.04] rounded-full blur-3xl pointer-events-none" />
        <div className="relative">
          <div className="inline-flex items-center gap-2 bg-[#141414] border border-[#262626] rounded-full px-3 sm:px-4 py-1.5 mb-4 sm:mb-6 animate-fade-up">
            <span className="w-1.5 h-1.5 bg-red-500 rounded-full pulse-dot" />
            <span className="text-caption font-medium">{t('home.badge')}</span>
          </div>

          <h1 className="text-display font-semibold mb-2 tracking-tight animate-fade-up animate-fade-up-1">
            {t('home.title1')} <span className="text-red-500">{t('home.title2')}</span>
          </h1>

          <p className="text-muted text-body mb-6 sm:mb-10 max-w-xl mx-auto animate-fade-up animate-fade-up-2 leading-relaxed">
            {t('home.subtitle')}
          </p>

          {/* Search row — larger, more prominent */}
          <div className="flex flex-col sm:flex-row gap-2 animate-fade-up animate-fade-up-3">
            <div className="relative flex-1 kivora-input-wrap rounded-2xl">
              <div className="absolute left-4 sm:left-6 top-1/2 -translate-y-1/2 text-muted2 pointer-events-none z-10">
                <IconSearch size={20} />
              </div>
              <input
                ref={inputRef}
                className="w-full bg-[#141414] border border-[#262626] rounded-2xl pl-11 sm:pl-16 pr-11 sm:pr-16 py-5 sm:py-10 text-lg sm:text-2xl lg:text-3xl text-white placeholder-muted2 transition-all focus:outline-none"
                placeholder={displayText || t('home.placeholder')}
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSearch()}
              />
              {query && (
                <button onClick={() => setQuery('')} className="absolute right-4 sm:right-6 top-1/2 -translate-y-1/2 text-muted2 hover:text-white transition-colors">
                  <svg width={14} height={14} viewBox="0 0 12 12" fill="none"><path d="M2 2l8 8M10 2L2 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                </button>
              )}
            </div>
            <button
              onClick={() => handleSearch()}
              disabled={loading || !query.trim()}
              className="bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-6 py-4 rounded-xl font-semibold text-body transition-colors flex items-center justify-center gap-2 press"
            >
              {loading ? <IconSpinner size={14} /> : <IconArrowRight size={14} />}
              {loading ? t('home.thinking') : t('home.explore')}
            </button>
          </div>

          {/* v5.18 — search errors now surface in the NoticeCard (same design
              as the delete confirmation card) instead of an inline banner.
              t() returns the key itself when missing, so compare before
              falling back to the English titles. */}
          {searchError && !loading && (() => {
            const errKey = `home.err.${searchErrorKind}`
            const translated = t(errKey)
            const title = translated === errKey
              ? (ERROR_TITLES[searchErrorKind] || ERROR_TITLES.generic)
              : translated
            return (
              <NoticeCard
                open
                icon={
                  searchErrorKind === 'credits' ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z" />
                    </svg>
                  ) : undefined
                }
                title={title}
                message={searchError}
                actionLabel={t('common.ok') === 'common.ok' ? 'OK' : t('common.ok')}
                onAction={() => { setSearchError(''); inputRef.current?.focus?.() }}
                onClose={() => setSearchError('')}
              />
            )
          })()}

          <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2 mt-3 animate-fade-up animate-fade-up-4">
            {loading ? (
              <div className="w-full max-w-xs mx-auto">
                <ThinkingState
                  stages={STAGE_CONFIGS.explore}
                  active={loading}
                  compact={true}
                />
              </div>
            ) : (
              PILL_KEYS.map(({ key, Icon, query: q, href }) => (
                <button
                  key={key}
                  onClick={() => href ? router.push(href) : handleSearch(q)}
                  className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-[#141414] border border-[#262626] hover:border-[#3a3a3a] hover:text-white text-muted rounded-full text-caption transition-all"
                >
                  <Icon size={12} />
                  {t(`home.pill.${key}`)}
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      {dataLoading ? (
        <>
          <section className="max-w-5xl mx-auto px-4 sm:px-6 pb-8 sm:pb-12">
            <div className="flex items-center gap-2 mb-3">
              <div className="skeleton w-3 h-3 rounded-sm" />
              <div className="skeleton w-24 h-3 rounded" />
            </div>
            <div className="space-y-1.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="skeleton border border-[#262626] rounded-xl px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="skeleton w-4 h-3 rounded" />
                    <div className="skeleton flex-1 h-3 rounded" style={{ maxWidth: `${60 + i * 8}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="max-w-5xl mx-auto px-4 sm:px-6 pb-12 sm:pb-16">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="skeleton w-3 h-3 rounded-sm" />
                <div className="skeleton w-28 h-3 rounded" />
              </div>
              <div className="skeleton w-16 h-3 rounded" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="skeleton border border-[#262626] rounded-xl p-5 h-32" />
              ))}
            </div>
          </section>
        </>
      ) : (
        <>
          {trending.length > 0 && (
            <section className="max-w-5xl mx-auto px-4 sm:px-6 pb-8 sm:pb-12">
              <div className="flex items-center gap-2 mb-3">
                <IconFlame size={14} className="text-red-500" />
                <span className="text-caption font-semibold text-muted uppercase tracking-widest">{t('home.trending')}</span>
              </div>
              <div className="space-y-1.5">
                {trending.map((item, i) => (
                  <button
                    key={item.slug}
                    onClick={() => router.push(`/explore/${item.slug}`)}
                    className="w-full flex items-center justify-between bg-[#141414] border border-white/[0.06] hover:border-white/[0.1] hover:bg-[#161616] rounded-xl px-4 sm:px-5 py-3.5 transition-all text-left group"
                  >
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                      <span className="text-[#2a2a2a] font-mono text-caption w-5 shrink-0">{String(i + 1).padStart(2, '0')}</span>
                      <span className="text-body text-muted group-hover:text-white transition-colors truncate">{item.query}</span>
                    </div>
                    <div className="flex items-center gap-1 ml-2 sm:ml-3 shrink-0 text-muted2">
                      <IconEye size={12} />
                      <span className="text-caption font-mono">{(item.views || 0).toLocaleString()}</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {cards.length > 0 && (
            <section className="max-w-5xl mx-auto px-4 sm:px-6 pb-12 sm:pb-16">
              <div className="flex items-center justify-between mb-3 sm:mb-4">
                <div className="flex items-center gap-2">
                  <IconTrending size={14} className="text-muted2" />
                  <span className="text-caption font-semibold text-muted uppercase tracking-widest">{t('home.recent')}</span>
                </div>
                <button onClick={() => router.push('/opportunities')} className="text-caption text-red-500 hover:text-red-400 transition-colors flex items-center gap-1">
                  {t('home.view_all')} <IconArrowRight size={12} />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {cards.map(card => (
                  <div key={card.slug} className="relative">
                  <button
                    onClick={() => router.push(`/explore/${card.slug}`)}
                    className="bg-[#141414] border border-white/[0.06] rounded-xl p-5 sm:p-6 text-left transition-all group hover:-translate-y-0.5 hover:border-white/[0.1] hover:bg-[#161616]"
                  >
                    <h3 className="font-semibold text-sm mb-2 group-hover:text-red-400 transition-colors line-clamp-2 leading-snug tracking-tight text-muted">
                      {card.result?.title || card.query}
                    </h3>
                    {card.result && (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[#d4d4d4] text-body font-medium">
                          <IconMoney size={14} />
                          {format(card.result.income_min || 0)} to {format(card.result.income_max || 0)}
                          <span className="text-muted2 text-caption font-normal">/{card.result.income_period || 'mo'}</span>
                        </div>
                        <div className="flex items-center gap-3 text-caption text-muted2">
                          <span className="flex items-center gap-1"><IconLightning size={12} />{card.result.start_days}d</span>
                          <span className="flex items-center gap-1"><IconTool size={12} />{format(card.result.monthly_cost || 0)}/mo</span>
                          <span className="flex items-center gap-1"><IconEye size={12} />{(card.views || 0).toLocaleString()}</span>
                        </div>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1 mt-3">
                      {(card.result?.tags || []).slice(0, 2).map(tag => (
                        <span key={tag} className="text-caption text-muted2 bg-[#0a0a0a] px-2 py-0.5 rounded-full font-mono">#{tag}</span>
                      ))}
                    </div>
                  </button>
                  <div className="absolute top-3 right-3 z-20">
                    <OutputMenu
                      direction="down"
                      align="right"
                      title={t('menu.actions')}
                      getText={() => exploreCardAsText(card)}
                      copyLabel={t('common.copy')}
                      copiedLabel={t('feedback.copied')}
                      shareData={() => ({
                        title: card.result?.title || card.query || 'Kivora',
                        text: '',
                        url: `${window.location.origin}/explore/${card.slug}`,
                      })}
                      shareLabel={t('menu.share')}
                      shareFallbackLabel={t('feedback.link_copied')}
                      errorText={t('export.failed')}
                      successText={t('feedback.export_done')}
                      startedText={t('feedback.export_started')}
                    />
                  </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {cards.length === 0 && (
            <section className="max-w-5xl mx-auto px-4 sm:px-6 pb-12 sm:pb-16 text-center">
              <div className="bg-[#141414] rounded-xl p-8 sm:p-12">
                <div className="w-10 h-10 bg-[#1a1a1a] rounded-xl flex items-center justify-center mx-auto mb-4">
                  <IconSearch size={20} className="text-muted2" />
                </div>
                <h3 className="font-semibold text-headline-sm mb-2 tracking-tight text-muted">{t('home.empty_title')}</h3>
                <p className="text-muted text-body">{t('home.empty_desc')}</p>
              </div>
            </section>
          )}
        </>
      )}

      <div className="border-t border-[#141414] py-4 sm:py-5 text-center">
        <p className="text-caption text-muted2 flex items-center justify-center gap-1.5 sm:gap-2 flex-wrap">
          {stats.views > 0 && <><span className="text-muted font-mono">{stats.views.toLocaleString()}</span> {t('home.stats.explored')} <span className="text-[#262626]">·</span> <span className="text-muted font-mono">{stats.total}</span> {t('home.stats.cached')} <span className="text-[#262626]">·</span></>}
          <span className="text-muted">{t('home.stats.free_forever')}</span>
          <span className="text-[#262626]">·</span>
          <span className="flex items-center gap-1"><IconGlobe size={12} /> {t('home.stats.built_for_world')}</span>
        </p>
      </div>
    </main>
  )
}
