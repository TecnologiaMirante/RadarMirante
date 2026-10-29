import { useState, useEffect, useMemo } from 'react'
import {
  Activity, MessageCircle, Heart, TrendingUp, FileText,
  Zap, BarChart2, Award, Clock, ArrowUpRight,
} from 'lucide-react'
import {
  AreaChart, Area, XAxis, YAxis, Tooltip as RechartTooltip,
  ResponsiveContainer, CartesianGrid, ReferenceLine,
} from 'recharts'
import { Card, CardContent } from '@/components/ui/card'
import { WordCloud } from '@/components/radar/WordCloud'
import { ActivityChart } from '@/components/radar/ActivityChart'
import { InstagramInsightsPanel } from '@/components/radar/InstagramInsightsPanel'
import { InfoTip } from '@/components/ui/InfoTip'
import { DateDropdown, getPresetLabel } from '@/components/ui/DateDropdown'
import { useTimeFilter } from '@/hooks/useTimeFilter'
import { getPosts, getRecentCommentTexts } from '@/services/radar'
import { useAccount } from '@/contexts/AccountContext'
import { MonitoringSince } from '@/components/ui/MonitoringSince'
import { cn } from '@/lib/utils'
import type { Timestamp } from 'firebase/firestore'
import type { RadarPost } from '@/types/radar'
import type { RadarAccountConfig } from '@/contexts/AccountContext'
import { Link } from 'react-router-dom'
import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Skeleton } from '@/components/ui/skeleton'

// ─── Config ───────────────────────────────────────────────────────────────────

const TIME_MS: Record<string, number | null> = {
  now:  1  * 60 * 60 * 1000,
  '3h': 3  * 60 * 60 * 1000,
  '6h': 6  * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '2d':  2  * 24 * 60 * 60 * 1000,
  '3d':  3  * 24 * 60 * 60 * 1000,
  '7d':  7  * 24 * 60 * 60 * 1000,
  '15d': 15 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  all:  null,
}

function StatCard({
  label, value, sub, icon, accent, delta, tooltip,
}: {
  label: string; value: string | number; sub?: string
  icon: React.ReactNode; accent?: string; delta?: number
  tooltip?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5 p-4 bg-card border border-border/60 rounded-xl">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="opacity-60">{icon}</span>
        <span className="truncate flex-1">{label}</span>
        {tooltip && <InfoTip side="bottom">{tooltip}</InfoTip>}
      </div>
      <p className={cn('text-2xl font-bold tabular-nums leading-none tracking-tight', accent ?? 'text-foreground')}>{value}</p>
      <div className="flex items-center gap-1.5">
        {sub && <p className="text-[10px] text-muted-foreground/60 truncate">{sub}</p>}
        {delta !== undefined && delta !== 0 && (
          <span className={cn('text-[10px] font-bold flex-shrink-0', delta > 0 ? 'text-green-400' : 'text-red-400')}>
            {delta > 0 ? '▲' : '▼'}{Math.abs(delta)}%
          </span>
        )}
      </div>
    </div>
  )
}

function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <p className="text-sm font-bold text-foreground">{title}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  )
}

function PlatformBar({ label, count, total, color }: {
  label: string; count: number; total: number; color: string
}) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5">
          <span className={cn('w-2 h-2 rounded-sm flex-shrink-0', color)} />
          <span className="text-foreground/80">{label}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="text-muted-foreground font-mono font-semibold tabular-nums">{count}</span>
          <span className="text-muted-foreground/50 w-7 text-right">{pct}%</span>
        </span>
      </div>
      <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
        <div className={cn('h-full rounded-full transition-all duration-500', color)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

const PLATFORM_CONFIG: Record<string, { label: string; color: string }> = {
  instagram: { label: 'Instagram', color: 'bg-pink-400' },
  imirante:  { label: 'Site',      color: 'bg-blue-400' },
  facebook:  { label: 'Facebook',  color: 'bg-indigo-400' },
  youtube:   { label: 'YouTube',   color: 'bg-red-400' },
  x:         { label: 'X',         color: 'bg-zinc-400' },
}

function TopPostRow({ post, rank }: { post: RadarPost; rank: number }) {
  const preview = post.text.slice(0, 65).trimEnd() + (post.text.length > 65 ? '…' : '')
  return (
    <Link to={`/radar/post/${post.id}`}>
      <div className="flex items-start gap-2.5 py-2.5 border-b border-border/30 last:border-0 hover:bg-accent/20 -mx-2 px-2 rounded transition-colors cursor-pointer">
        <span className="text-xs font-mono font-bold text-muted-foreground/40 w-4 flex-shrink-0 mt-0.5">{rank}</span>
        <div className="flex-1 min-w-0">
          <p className="text-xs leading-snug text-foreground/90">
            {preview || <span className="italic text-muted-foreground">Sem legenda</span>}
          </p>
          <div className="flex items-center gap-2.5 mt-1">
            <span className="flex items-center gap-0.5 text-xs text-primary font-bold tabular-nums">
              <MessageCircle className="w-2.5 h-2.5" />
              {post.metrics.comments >= 1000 ? `${(post.metrics.comments/1000).toFixed(1)}k` : post.metrics.comments}
            </span>
            <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground/60">
              <Heart className="w-2 h-2" />
              {post.metrics.likes >= 1000 ? `${(post.metrics.likes/1000).toFixed(1)}k` : post.metrics.likes}
            </span>
            <span className={cn('text-[10px] font-bold',
              post.trendScore >= 65 ? 'text-red-400' : post.trendScore >= 40 ? 'text-primary' : 'text-muted-foreground'
            )}>
              ⚡{post.trendScore}
            </span>
          </div>
        </div>
      </div>
    </Link>
  )
}

// ─── Score evolution chart ────────────────────────────────────────────────────

interface ScoreSlot {
  label: string
  avg: number
  max: number
  count: number
}

function buildScoreSlots(posts: RadarPost[], displayTime: string): ScoreSlot[] {
  const scored = posts.filter(p => p.trendScore > 0)
  if (scored.length === 0) return []

  const isShortPeriod = ['now', '3h', '6h'].includes(displayTime)

  // Group by hour for short periods, by day otherwise
  const map = new Map<string, { sum: number; max: number; count: number }>()
  scored.forEach(p => {
    const d = (p.publishedAt as unknown as Timestamp).toDate()
    let key: string
    if (isShortPeriod) {
      key = `${String(d.getHours()).padStart(2, '0')}h`
    } else {
      key = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
    }
    const cur = map.get(key) ?? { sum: 0, max: 0, count: 0 }
    cur.sum += p.trendScore
    cur.max = Math.max(cur.max, p.trendScore)
    cur.count++
    map.set(key, cur)
  })

  return Array.from(map.entries())
    .map(([label, v]) => ({ label, avg: Math.round(v.sum / v.count), max: v.max, count: v.count }))
    .slice(-30) // max 30 pontos
}

function ScoreTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number; payload: ScoreSlot }>; label?: string }) {
  if (!active || !payload?.length) return null
  const { avg, max, count } = payload[0].payload
  const zone = avg >= 65 ? { label: 'Trending 🔥', color: '#ef4444' } : avg >= 40 ? { label: 'Aquecendo ⚡', color: 'hsl(var(--primary))' } : { label: 'Baixo engajamento', color: '#6b7280' }
  return (
    <div className="bg-popover border border-border rounded-lg shadow-lg p-3 text-xs space-y-1.5" style={{ minWidth: 160 }}>
      <p className="font-semibold text-foreground">{label}</p>
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground">Score médio</span>
        <span className="font-bold text-foreground">{avg}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground">Score máximo</span>
        <span className="font-medium text-foreground">{max}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground">Posts</span>
        <span className="text-foreground">{count}</span>
      </div>
      <div className="pt-1 border-t border-border/50 flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: zone.color }} />
        <span style={{ color: zone.color }}>{zone.label}</span>
      </div>
    </div>
  )
}

function ScoreEvolutionChart({ posts, loading, displayTime }: { posts: RadarPost[]; loading: boolean; displayTime: string }) {
  const slots = useMemo(() => buildScoreSlots(posts, displayTime), [posts, displayTime])

  if (loading) {
    return (
      <div className="h-[220px] rounded-lg space-y-2 p-2">
        <div className="flex items-end gap-1 h-full">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="flex-1 rounded" style={{ height: `${30 + (i % 4) * 15}%` }} />
          ))}
        </div>
      </div>
    )
  }
  if (slots.length < 2) {
    return (
      <div className="h-[220px] flex flex-col items-center justify-center gap-2">
        <p className="text-xs text-muted-foreground/50">Dados insuficientes para o período.</p>
        <p className="text-[10px] text-muted-foreground/30">Tente um intervalo maior</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Zone legend */}
      <div className="flex items-center gap-4 text-[10px]">
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-red-400" />
          <span className="text-muted-foreground">Trending <span className="text-red-400 font-semibold">≥65</span></span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-primary" />
          <span className="text-muted-foreground">Aquecendo <span className="text-primary font-semibold">40–64</span></span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-muted-foreground/40" />
          <span className="text-muted-foreground">Baixo <span className="font-semibold">&lt;40</span></span>
        </span>
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={slots} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.25} />
              <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.35} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
            tickLine={false}
            axisLine={false}
            ticks={[0, 40, 65, 100]}
          />
          <RechartTooltip content={<ScoreTooltip />} />
          {/* Zone fill — trending */}
          <ReferenceLine y={65} stroke="#ef4444" strokeDasharray="5 4" opacity={0.5}
            label={{ value: 'trending', position: 'insideTopRight', fontSize: 9, fill: '#ef444488', dy: -4 }}
          />
          {/* Zone fill — candidate */}
          <ReferenceLine y={40} stroke="hsl(var(--primary))" strokeDasharray="5 4" opacity={0.4}
            label={{ value: 'aquecendo', position: 'insideTopRight', fontSize: 9, fill: 'hsl(var(--primary) / 0.6)', dy: -4 }}
          />
          <Area
            type="monotone"
            dataKey="avg"
            stroke="hsl(var(--primary))"
            strokeWidth={2.5}
            fill="url(#scoreGrad)"
            dot={false}
            activeDot={{ r: 5, fill: 'hsl(var(--primary))', strokeWidth: 2, stroke: 'hsl(var(--background))' }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

// ─── Comparative section ─────────────────────────────────────────────────────

interface AccountSummary {
  cfg: RadarAccountConfig
  posts: number
  trending: number
  comments: number
  avgScore: number
}

function ComparisonSection({ sinceMs, displayTime }: { sinceMs: number | null; displayTime: string }) {
  const { accounts, account: selectedAccount } = useAccount()
  const [summaries, setSummaries] = useState<AccountSummary[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (accounts.length < 2) { setLoading(false); return }
    setLoading(true)
    Promise.all(
      accounts.map(async cfg => {
        const posts = await getPosts({ platform: 'all', time: 'all', sort: 'recent' }, cfg.id)
        const filtered = sinceMs !== null
          ? posts.filter(p => (p.publishedAt as unknown as Timestamp).toMillis() >= sinceMs)
          : posts
        const trending = filtered.filter(p => p.status === 'trending').length
        const comments = filtered.reduce((s, p) => s + p.metrics.comments, 0)
        const scored = filtered.filter(p => p.trendScore > 0)
        const avgScore = scored.length ? Math.round(scored.reduce((s, p) => s + p.trendScore, 0) / scored.length) : 0
        return { cfg, posts: filtered.length, trending, comments, avgScore }
      })
    )
      .then(setSummaries)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [accounts.map(a => a.id).join(','), sinceMs])

  if (accounts.length < 2) return null

  const maxComments = Math.max(1, ...summaries.map(s => s.comments))

  return (
    <Card className="border-border/60">
      <CardContent className="p-5">
        <SectionTitle title="Comparativo de contas" sub={`· ${displayTime === 'all' ? 'total histórico' : 'no período'}`} />
        {loading ? (
          <div className="space-y-2 mt-3">
            {accounts.map(a => (
            <div key={a.id} className="flex items-center gap-3 py-1">
              <Skeleton className="w-2 h-2 rounded-full flex-shrink-0" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="w-16 h-4 flex-shrink-0" />
            </div>
          ))}
          </div>
        ) : (
          <div className="space-y-3 mt-3">
            {summaries.sort((a, b) => b.comments - a.comments).map(s => (
              <div key={s.cfg.id}
                className={cn(
                  'rounded-lg border px-3 py-2.5 transition-colors',
                  s.cfg.id === selectedAccount ? 'border-primary/30 bg-primary/5' : 'border-border/40 bg-muted/10',
                )}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.cfg.color }} />
                  <span className="text-xs font-semibold text-foreground truncate flex-1">{s.cfg.displayName}</span>
                  <span className="text-[10px] text-muted-foreground">{s.posts} posts</span>
                </div>
                <div className="h-1.5 bg-secondary rounded-full overflow-hidden mb-1.5">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${(s.comments / maxComments) * 100}%`, backgroundColor: s.cfg.color }}
                  />
                </div>
                <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                  <span><strong className="text-foreground">{s.comments.toLocaleString('pt-BR')}</strong> comentários</span>
                  {s.trending > 0 && (
                    <span className="text-orange-400"><strong>{s.trending}</strong> trending</span>
                  )}
                  {s.avgScore > 0 && (
                    <span className="ml-auto">score médio <strong className="text-foreground">{s.avgScore}</strong></span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const { account, getAccount } = useAccount()
  const accountConfig = getAccount(account)
  const [allPosts, setAllPosts] = useState<RadarPost[]>([])
  const [loading, setLoading] = useState(true)
  const { time: displayTime, customFrom, customTo, set: setDisplayTime } = useTimeFilter()
  const [commentTexts, setCommentTexts] = useState<string[]>([])
  const [cloudLoading, setCloudLoading] = useState(false)

  useEffect(() => {
    setLoading(true)
    getPosts({ platform: 'all', time: 'all', sort: 'recent' }, account)
      .then(data => setAllPosts(data))
      .catch(err => console.error('[Insights]', err))
      .finally(() => setLoading(false))
  }, [account])

  const posts = useMemo(() => {
    if (displayTime === 'custom') {
      const from = customFrom ?? 0
      const to = customTo ?? Date.now()
      return allPosts.filter(p => {
        const ms = (p.publishedAt as unknown as Timestamp).toMillis()
        return ms >= from && ms <= to
      })
    }
    const cutoff = TIME_MS[displayTime]
    if (cutoff === null) return allPosts
    const since = Date.now() - cutoff
    return allPosts.filter(p => {
      const ts = p.publishedAt as unknown as Timestamp
      return ts.toMillis() >= since
    })
  }, [allPosts, displayTime, customFrom, customTo])

  useEffect(() => {
    setCloudLoading(true)
    const cutoff = TIME_MS[displayTime] ?? null
    const sinceMs = cutoff !== null ? Date.now() - cutoff : Date.now() - 7 * 24 * 60 * 60 * 1000
    getRecentCommentTexts(sinceMs, undefined, account)
      .then(setCommentTexts)
      .catch(console.error)
      .finally(() => setCloudLoading(false))
  }, [displayTime, account])

  const trendingPosts  = useMemo(() => posts.filter(p => p.status === 'trending'),   [posts])
  const candidatePosts = useMemo(() => posts.filter(p => p.status === 'candidate'),  [posts])
  const analyzedPosts  = useMemo(() => posts.filter(p => p.status === 'analyzed'),   [posts])

  const totalComments  = useMemo(() => posts.reduce((s, p) => s + p.metrics.comments, 0), [posts])
  const totalLikes     = useMemo(() => posts.reduce((s, p) => s + p.metrics.likes, 0), [posts])
  const totalViews     = useMemo(() => posts.reduce((s, p) => s + (p.metrics.views ?? 0), 0), [posts])
  const scoredPosts    = useMemo(() => posts.filter(p => p.trendScore > 0), [posts])
  const avgScore       = scoredPosts.length ? Math.round(scoredPosts.reduce((s, p) => s + p.trendScore, 0) / scoredPosts.length) : 0
  const avgComments    = posts.length ? Math.round(totalComments / posts.length) : 0
  const aiCoverage     = posts.length > 0 ? Math.round((analyzedPosts.length / posts.length) * 100) : 0

  const topByComments  = useMemo(() => [...posts].sort((a, b) => b.metrics.comments - a.metrics.comments), [posts])
  const top8           = topByComments.slice(0, 8)

  const mostRecent = useMemo(() =>
    allPosts.length > 0
      ? [...allPosts].sort((a, b) =>
          (b.publishedAt as unknown as Timestamp).toMillis() -
          (a.publishedAt as unknown as Timestamp).toMillis()
        )[0]
      : null,
    [allPosts])

  const topWords = useMemo(() => {
    if (commentTexts.length === 0) return []
    const stopwords = new Set(['de','a','o','e','do','da','em','que','para','com','uma','um','no','na','os','as','se','por','mais','mas','foi','ele','ao','dos','das','já','sua','seu','tem','não','é','ou','quando','isso','esta','vai','só','porque','aqui','como','também','muito','sem','essa','esse','ser','ter','fazer','pode','sobre'])
    const freq: Record<string, number> = {}
    commentTexts.forEach(t => {
      t.toLowerCase().replace(/@[\w.]+/g, ' ').split(/\s+/).forEach(w => {
        const clean = w.replace(/[^a-záàâãéèêíóôõúüçñ]/gi, '')
        if (clean.length > 3 && clean.length <= 20 && !stopwords.has(clean)) freq[clean] = (freq[clean] ?? 0) + 1
      })
    })
    return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 8)
  }, [commentTexts])

  const scoreDistribution = useMemo(() => [
    { label: '80+',   min: 80, max: 100, color: 'bg-red-500',              emoji: '🔥' },
    { label: '65–79', min: 65, max: 79,  color: 'bg-orange-400',           emoji: '📈' },
    { label: '40–64', min: 40, max: 64,  color: 'bg-yellow-400',           emoji: '👀' },
    { label: '0–39',  min: 0,  max: 39,  color: 'bg-muted-foreground/40',  emoji: '📊' },
  ].map(b => ({ ...b, count: posts.filter(p => p.trendScore >= b.min && p.trendScore <= b.max).length })), [posts])

  const bestHour = useMemo(() => {
    const today = new Date().toDateString()
    const hourMap: Record<number, number> = {}
    posts.forEach(p => {
      const d = (p.publishedAt as unknown as Timestamp).toDate()
      if (d.toDateString() !== today) return
      const h = d.getHours()
      hourMap[h] = (hourMap[h] ?? 0) + p.metrics.comments
    })
    const best = Object.entries(hourMap).sort((a, b) => Number(b[1]) - Number(a[1]))[0]
    return best ? `${String(best[0]).padStart(2, '0')}h` : null
  }, [posts])

  const periodDeltas = useMemo(() => {
    if (posts.length < 4) return { posts: 0, comments: 0, score: 0 }
    const sorted = [...posts].sort((a, b) =>
      (a.publishedAt as unknown as Timestamp).toDate().getTime() - (b.publishedAt as unknown as Timestamp).toDate().getTime()
    )
    const mid = Math.floor(sorted.length / 2)
    const older = sorted.slice(0, mid)
    const newer = sorted.slice(mid)
    const pct = (a: number, b: number) => b === 0 ? 0 : Math.round(((a - b) / b) * 100)
    const sumComments = (arr: typeof posts) => arr.reduce((s, p) => s + p.metrics.comments, 0)
    const avgScoreFn  = (arr: typeof posts) => arr.length ? Math.round(arr.reduce((s, p) => s + p.trendScore, 0) / arr.length) : 0
    return {
      posts:    pct(newer.length, older.length),
      comments: pct(sumComments(newer), sumComments(older)),
      score:    pct(avgScoreFn(newer), avgScoreFn(older)),
    }
  }, [posts])

  const earliestPostMs = useMemo(() => {
    if (allPosts.length === 0) return undefined
    return Math.min(...allPosts.map(p => (p.publishedAt as unknown as Timestamp).toMillis()))
  }, [allPosts])

  const overrideAllLabel = useMemo(() => {
    if (!earliestPostMs) return undefined
    const d = new Date(earliestPostMs)
    return `Desde ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
  }, [earliestPostMs])

  const timeLabel = getPresetLabel(displayTime, customFrom, customTo, overrideAllLabel)

  const sinceMs = useMemo(() => {
    if (displayTime === 'custom') return customFrom ?? null
    const cutoff = TIME_MS[displayTime]
    return cutoff !== null ? Date.now() - cutoff : null
  }, [displayTime, customFrom])

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
            <BarChart2 className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground leading-none">Dashboard</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {loading
                ? 'Carregando…'
                : `${posts.length} de ${allPosts.length} publicações · ${timeLabel.toLowerCase()}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {accountConfig?.collectingSince && (
            <MonitoringSince since={accountConfig.collectingSince} />
          )}
          <DateDropdown
            value={displayTime}
            customFrom={customFrom}
            customTo={customTo}
            onChange={(time, from, to) => setDisplayTime(time, from, to)}
            overrideAllLabel={overrideAllLabel}
          />
        </div>
      </div>

      {/* KPI grid — 4 colunas × 2 linhas */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total" value={loading ? '—' : posts.length}
          sub={periodDeltas.posts !== 0 ? `${periodDeltas.posts > 0 ? '+' : ''}${periodDeltas.posts}% vs período ant.` : `${posts.length} publicações`}
          icon={<Activity className="w-3.5 h-3.5" />}
          delta={loading ? undefined : periodDeltas.posts} />
        <StatCard label="Repercutindo" value={loading ? '—' : trendingPosts.length}
          sub="trending agora" icon={<span className="text-xs">🔴</span>}
          accent={trendingPosts.length > 0 ? 'text-red-400' : undefined} />
        <StatCard label="Aquecendo" value={loading ? '—' : candidatePosts.length}
          sub="candidatos" icon={<TrendingUp className="w-3.5 h-3.5" />}
          accent={candidatePosts.length > 0 ? 'text-primary' : undefined} />
        <StatCard label="Hora de pico" value={loading ? '—' : bestHour ?? '—'}
          sub="hoje" icon={<Clock className="w-3.5 h-3.5" />}
          accent={bestHour ? 'text-yellow-400' : undefined} />
        <StatCard label="Comentários" value={loading ? '—' : totalComments >= 1000 ? `${(totalComments/1000).toFixed(1)}k` : totalComments}
          sub={`~${avgComments}/post`} icon={<MessageCircle className="w-3.5 h-3.5" />} accent="text-primary"
          delta={loading ? undefined : periodDeltas.comments}
          tooltip={<>
            <p className="font-semibold text-foreground mb-1">Total de comentários</p>
            <p className="text-muted-foreground">Soma de comentários de todas as publicações no período.</p>
            <p className="text-muted-foreground mt-1.5"><strong className="text-foreground">~{avgComments}/post</strong> é a média de comentários por publicação.</p>
          </>} />
        <StatCard label="Curtidas" value={loading ? '—' : totalLikes >= 1000 ? `${(totalLikes/1000).toFixed(1)}k` : totalLikes}
          sub={totalViews > 0 ? `${totalViews >= 1000 ? `${(totalViews/1000).toFixed(1)}k` : totalViews} views` : undefined}
          icon={<Heart className="w-3.5 h-3.5" />} />
        <StatCard label="Score médio" value={loading ? '—' : scoredPosts.length > 0 ? avgScore : '—'}
          sub={scoredPosts.length > 0 ? `${scoredPosts.length}/${posts.length} pontuados` : 'aguardando'}
          icon={<Zap className="w-3.5 h-3.5" />}
          accent={avgScore >= 65 ? 'text-red-400' : avgScore >= 40 ? 'text-primary' : undefined}
          delta={loading || scoredPosts.length === 0 ? undefined : periodDeltas.score}
          tooltip={<>
            <p className="font-semibold text-foreground mb-1.5">Trend Score médio (0–100)</p>
            <div className="space-y-1 text-muted-foreground">
              <p><strong className="text-red-400">🔥 80+</strong> — Viral, pautar agora</p>
              <p><strong className="text-orange-400">📈 65–79</strong> — Em alta, monitorar</p>
              <p><strong className="text-yellow-400">👀 40–64</strong> — Aquecendo</p>
              <p><strong className="text-muted-foreground">📊 0–39</strong> — Volume normal</p>
            </div>
          </>} />
        <StatCard label="Analisados IA" value={loading ? '—' : analyzedPosts.length}
          sub={`${aiCoverage}% cobertura`} icon={<FileText className="w-3.5 h-3.5" />}
          accent={analyzedPosts.length > 0 ? 'text-green-400' : undefined}
          tooltip={<>
            <p className="font-semibold text-foreground mb-1">Análises editoriais (IA)</p>
            <p className="text-muted-foreground mb-1">Publicações já processadas pela IA para identificar pautas jornalísticas.</p>
            <p className="text-muted-foreground"><strong className="text-foreground">{aiCoverage}% cobertura</strong> — proporção de posts analisados no período.</p>
          </>} />
      </div>

      {/* Engagement overview — acima do gráfico de atividade */}
      <Card className="border-border/60">
        <CardContent className="p-5">
          <SectionTitle title="Visão geral de engajamento" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Total comentários', value: totalComments.toLocaleString('pt-BR'), icon: <MessageCircle className="w-4 h-4" />, accent: 'text-primary' },
              { label: 'Total curtidas',    value: totalLikes.toLocaleString('pt-BR'),    icon: <Heart className="w-4 h-4" />,          accent: 'text-pink-400' },
              { label: 'Eng. médio/post',   value: Math.round((totalComments + totalLikes) / Math.max(posts.length, 1)).toLocaleString('pt-BR'), icon: <Zap className="w-4 h-4" />, accent: 'text-yellow-400' },
              { label: 'Posts analisados',  value: `${analyzedPosts.length} / ${posts.length}`, icon: <Award className="w-4 h-4" />, accent: 'text-green-400' },
            ].map(item => (
              <div key={item.label} className="text-center space-y-1">
                <div className="flex items-center justify-center">
                  <span className="text-muted-foreground/50">{item.icon}</span>
                </div>
                <p className={cn('text-xl font-bold tabular-nums', item.accent)}>{loading ? '—' : item.value}</p>
                <p className="text-[10px] text-muted-foreground/60">{item.label}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Comparativo de contas */}
      <ComparisonSection sinceMs={sinceMs} displayTime={timeLabel.toLowerCase()} />

      {/* Activity chart */}
      <Card className="border-border/60">
        <CardContent className="p-5">
          <SectionTitle title="Publicações no período" sub={`· ${timeLabel.toLowerCase()}`} />
          <ActivityChart posts={posts} loading={loading} timeFilter={displayTime} />
        </CardContent>
      </Card>

      {/* Score evolution */}
      <Card className="border-border/60">
        <CardContent className="p-5">
          <SectionTitle title="Evolução do score médio" sub="· score médio dos posts publicados por dia" />
          <div className="mt-4">
            <ScoreEvolutionChart posts={posts} loading={loading} displayTime={displayTime} />
          </div>
        </CardContent>
      </Card>

      {/* Score distribution */}
      <Card className="border-border/60">
          <CardContent className="p-5">
            <SectionTitle title="Distribuição de score" />
            <div className="space-y-3">
              {scoreDistribution.map(b => (
                <PlatformBar
                  key={b.label}
                  label={`${b.emoji} Score ${b.label}`}
                  count={b.count}
                  total={posts.length}
                  color={b.color}
                />
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-border/40 grid grid-cols-2 gap-2">
              <div className="text-center">
                <p className="text-xs text-muted-foreground">Prontos para analisar</p>
                <p className="text-xl font-bold text-primary">
                  {posts.filter(p => p.trendScore >= 65 && p.status !== 'analyzed').length}
                </p>
              </div>
              <div className="text-center">
                <p className="text-xs text-muted-foreground">Cobertura IA</p>
                <p className="text-xl font-bold text-green-400">{aiCoverage}%</p>
              </div>
            </div>
      </CardContent>
      </Card>

      {/* WordCloud + sidebar direita */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_280px] gap-4 items-start">

        {/* Nuvem de palavras — ocupa toda a altura disponível */}
        <Card className="border-border/60">
          <CardContent className="p-5">
            <SectionTitle title="Palavras mais mencionadas" sub="· nos comentários coletados" />
            <WordCloud texts={commentTexts} loading={cloudLoading} height={380} />
          </CardContent>
        </Card>

        {/* Sidebar com itens do radar */}
        <div className="space-y-3">

          {/* Top posts */}
          <Card className="border-border/60">
            <CardContent className="p-4">
              <p className="text-[10px] font-bold text-muted-foreground/70 uppercase tracking-widest mb-2.5">Top engajamento</p>
              {loading ? (
                <div className="space-y-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Skeleton className="w-4 h-4 flex-shrink-0 rounded" />
                      <Skeleton className="h-4 flex-1" />
                      <Skeleton className="w-12 h-4 flex-shrink-0" />
                    </div>
                  ))}
                </div>
              ) : top8.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">Sem dados</p>
              ) : (
                top8.slice(0, 6).map((p, i) => <TopPostRow key={p.id} post={p} rank={i + 1} />)
              )}
            </CardContent>
          </Card>

          {/* Mais recente */}
          {mostRecent && !loading && (
            <Card className="border-border/60">
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-muted-foreground/50" />
                  <p className="text-[10px] font-bold text-muted-foreground/70 uppercase tracking-widest">Mais recente</p>
                </div>
                <p className="text-xs text-foreground/80 leading-snug line-clamp-2">
                  {mostRecent.text || <span className="italic text-muted-foreground">Sem legenda</span>}
                </p>
                <div className="flex items-center justify-between">
                  <p className="text-[10px] text-muted-foreground/50">
                    {formatDistanceToNow((mostRecent.publishedAt as unknown as Timestamp).toDate(), { addSuffix: true, locale: ptBR })}
                    {' · '}{PLATFORM_CONFIG[mostRecent.platform]?.label ?? mostRecent.platform}
                  </p>
                  <Link to={`/radar/post/${mostRecent.id}`}
                    className="text-[10px] text-primary hover:underline flex items-center gap-0.5">
                    ver <ArrowUpRight className="w-3 h-3" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Palavras em destaque */}
          {topWords.length > 0 && (
            <Card className="border-border/60">
              <CardContent className="p-4">
                <p className="text-[10px] font-bold text-muted-foreground/70 uppercase tracking-widest mb-2.5">Palavras em destaque</p>
                <div className="flex flex-wrap gap-1.5">
                  {topWords.map(([word, freq]) => (
                    <span key={word}
                      className="px-2 py-1 rounded-md bg-secondary border border-border/60 text-xs text-foreground/80 font-medium flex items-center gap-1.5">
                      {word}
                      <span className="text-[9px] text-muted-foreground/60 font-mono bg-background/50 rounded px-0.5">{freq}×</span>
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Instagram Insights */}
          <Card className="border-pink-500/20 bg-gradient-to-b from-pink-500/3 to-transparent">
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5 mb-3">
                <div className="w-4 h-4 rounded-sm bg-gradient-to-br from-pink-400 via-purple-400 to-orange-400 flex items-center justify-center flex-shrink-0">
                  <span className="text-[8px] text-white font-bold">IG</span>
                </div>
                <p className="text-[10px] font-bold text-muted-foreground/70 uppercase tracking-widest">Instagram Insights</p>
              </div>
              <InstagramInsightsPanel />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
