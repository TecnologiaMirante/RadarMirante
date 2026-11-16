import { createContext, useContext, useMemo, useState, useEffect, type ReactNode } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '@/services/firebase'
import { useAuth } from '@/hooks/useAuth'

// Logos
import imiranteLogo from '@/assets/imirante_logo.png'
import imiranteEsporteLogo from '@/assets/imiranteesporte_logo.png'
import tvmiranteLogo from '@/assets/tvmirante_logo.png'
import imirantepoliticaLogo from '@/assets/imirantepolitica_logo.png'
import mirantefmLogo from '@/assets/mirantefm96_logo.png'
import geglobomaranhaoLogo from '@/assets/geglobomaranhao_logo.png'
import g1maranhaoLogo from '@/assets/g1maranhao_logo.png'
import mirantenewsfmLogo from '@/assets/mirantenewsfm_logo.png'
import programadaquiLogo from '@/assets/programadaqui_logo.png'

export const ACCOUNT_LOGOS: Record<string, string | undefined> = {
  imirante: imiranteLogo,
  imiranteesporte: imiranteEsporteLogo,
  tvmirante: tvmiranteLogo,
  imirantepolitica: imirantepoliticaLogo,
  mirantefm: mirantefmLogo,
  'ge.globomaranhao': geglobomaranhaoLogo,
  'g1maranhao': g1maranhaoLogo,
  mirantenewsfm: mirantenewsfmLogo,
  programadaqui: programadaquiLogo,
}

export type AccountProfile = 'editorial' | 'viral' | 'politica' | 'radio' | 'esporte'

export interface RadarAccountConfig {
  id: string
  displayName: string
  shortName: string
  color: string
  active: boolean
  emProducao: boolean
  order: number
  profile: AccountProfile
  collectingSince?: string  // ISO date (YYYY-MM-DD) when the Radar started monitoring this account
}

export type RadarAccount = string

// Static fallback data for known accounts — used while Firestore loads
// and as backward-compat exports for existing consumers
const STATIC_ACCOUNTS: RadarAccountConfig[] = [
  { id: 'imirante', displayName: '@imirante', shortName: 'iMirante', color: '#38B6FF', active: true, emProducao: false, order: 0, profile: 'editorial', collectingSince: '2026-09-21' },
  { id: 'imiranteesporte', displayName: 'Imirante Esporte', shortName: 'Esporte', color: '#91BD32', active: true, emProducao: false, order: 1, profile: 'esporte', collectingSince: '2026-10-08' },
  { id: 'imirantepolitica', displayName: 'Imirante Política', shortName: 'Política', color: '#9333EA', active: true, emProducao: false, order: 2, profile: 'editorial', collectingSince: '2026-10-01' },
  { id: 'g1maranhao', displayName: 'G1 Maranhão', shortName: 'G1 MA', color: '#E8342A', active: true, emProducao: false, order: 3, profile: 'editorial', collectingSince: '2026-10-20' },
  { id: 'ge.globomaranhao', displayName: 'GE Maranhão', shortName: 'GE MA', color: '#41AD62', active: true, emProducao: false, order: 4, profile: 'esporte', collectingSince: '2026-10-19' },
  { id: 'mirantefm', displayName: 'Mirante FM 96,1', shortName: 'FM 96,1', color: '#FF7401', active: true, emProducao: false, order: 5, profile: 'radio', collectingSince: '2026-10-05' },
  { id: 'tvmirante', displayName: 'TV Mirante', shortName: 'TV', color: '#0049AF', active: true, emProducao: false, order: 6, profile: 'viral', collectingSince: '2026-09-29' },
  { id: 'mirantenewsfm', displayName: 'Mirante News FM 104,1', shortName: 'News FM', color: '#1726AD', active: true, emProducao: false, order: 7, profile: 'radio', collectingSince: '2026-10-29' },
  { id: 'programadaqui', displayName: '@programadaqui', shortName: 'Daqui', color: '#06B6D4', active: true, emProducao: false, order: 8, profile: 'radio', collectingSince: '2026-11-16' },
]

export const ACCOUNT_COLORS: Record<string, string> = { imirante: '#38B6FF', imiranteesporte: '#91BD32', imirantepolitica: '#9333EA', mirantefm: '#D85587', 'ge.globomaranhao': '#41AD62', 'g1maranhao': '#E8342A', tvmirante: '#0049AF', mirantenewsfm: '#1726AD', programadaqui: '#06B6D4' }
export const ACCOUNT_PAGE_TITLES: Record<string, string> = { imirante: 'Radar iMirante', imiranteesporte: 'Radar Imirante Esporte', imirantepolitica: 'Radar Imirante Política', mirantefm: 'Radar Mirante FM', 'ge.globomaranhao': 'Radar GE Maranhão', 'g1maranhao': 'Radar G1 Maranhão', tvmirante: 'Radar TV Mirante', mirantenewsfm: 'Radar Mirante News FM', programadaqui: 'Radar Programa Daqui' }

interface AccountContextValue {
  account: string
  setAccount: (a: string) => void
  accounts: RadarAccountConfig[]     // only accounts this user can access
  accountsLoading: boolean
  getAccount: (id: string) => RadarAccountConfig | undefined
}

const AccountContext = createContext<AccountContextValue>({
  account: 'imirante',
  setAccount: () => { },
  accounts: STATIC_ACCOUNTS,
  accountsLoading: false,
  getAccount: (id) => STATIC_ACCOUNTS.find(a => a.id === id),
})

function getSavedAccount(): string {
  try { return localStorage.getItem('radar-account') ?? 'imirante' } catch { }
  return 'imirante'
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const { role, userAccounts, loading: authLoading } = useAuth()
  const [allAccounts, setAllAccounts] = useState<RadarAccountConfig[]>(STATIC_ACCOUNTS)
  const [firestoreReady, setFirestoreReady] = useState(false)
  const [account, setAccountState] = useState<string>(getSavedAccount)

  // Merge Firestore accounts with static — Firestore overrides fields, static defines the baseline.
  // New accounts added to STATIC_ACCOUNTS appear immediately without needing a seed script.
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'radarAccounts'),
      (snap) => {
        const firestoreById: Record<string, Partial<RadarAccountConfig>> = {}
        snap.docs.forEach(d => { firestoreById[d.id] = d.data() as Partial<RadarAccountConfig> })

        const merged = STATIC_ACCOUNTS.map(s => ({
          ...s,
          ...(firestoreById[s.id] ?? {}),
        })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

        setAllAccounts(merged)
        setFirestoreReady(true)
      },
      () => { setFirestoreReady(true) },
    )
    return unsub
  }, [])

  // Compute visible accounts based on role
  const accounts = useMemo<RadarAccountConfig[]>(() => {
    if (authLoading || !firestoreReady) return []
    const active = allAccounts.filter(a => a.active)
    if (role === 'superadmin' || role === 'admin') return active
    return active.filter(a => userAccounts.includes(a.id))
  }, [allAccounts, firestoreReady, authLoading, role, userAccounts])

  // If saved account is no longer accessible, reset to first available
  useEffect(() => {
    if (authLoading || !firestoreReady || accounts.length === 0) return
    if (!accounts.find(a => a.id === account)) {
      setAccountState(accounts[0].id)
    }
  }, [accounts, account, authLoading, firestoreReady])

  function setAccount(a: string) {
    setAccountState(a)
    try { localStorage.setItem('radar-account', a) } catch { }
  }

  function getAccount(id: string): RadarAccountConfig | undefined {
    return allAccounts.find(a => a.id === id)
  }

  return (
    <AccountContext.Provider value={{
      account,
      setAccount,
      accounts,
      accountsLoading: !firestoreReady || authLoading,
      getAccount,
    }}>
      {children}
    </AccountContext.Provider>
  )
}

export function useAccount() {
  return useContext(AccountContext)
}
