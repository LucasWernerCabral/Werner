import { useEffect, useState } from 'react'

/** Tema do app: automático (segue o aparelho), claro ou escuro. Guardado só no aparelho. */
export type PreferenciaTema = 'auto' | 'claro' | 'escuro'
const CHAVE = 'werner.tema'

export function lerPreferencia(): PreferenciaTema {
  try {
    const v = localStorage.getItem(CHAVE)
    return v === 'claro' || v === 'escuro' ? v : 'auto'
  } catch { return 'auto' }
}

export function temaEfetivo(p: PreferenciaTema, aparelhoEscuro: boolean): 'claro' | 'escuro' {
  return p === 'auto' ? (aparelhoEscuro ? 'escuro' : 'claro') : p
}

const midia = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null)

function aplicar(p: PreferenciaTema) {
  const t = temaEfetivo(p, !!midia()?.matches)
  document.documentElement.setAttribute('data-tema', t)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'escuro' ? '#0B0F14' : '#0B1F33')
}

export function useTema() {
  const [pref, setPref] = useState<PreferenciaTema>(lerPreferencia)
  useEffect(() => {
    aplicar(pref)
    try { if (pref === 'auto') localStorage.removeItem(CHAVE); else localStorage.setItem(CHAVE, pref) } catch { /* sem armazenamento */ }
    const m = midia()
    if (pref !== 'auto' || !m) return
    const ouvir = () => aplicar('auto')
    m.addEventListener?.('change', ouvir)
    return () => m.removeEventListener?.('change', ouvir)
  }, [pref])
  const proximo = () => setPref((p) => (p === 'auto' ? 'escuro' : p === 'escuro' ? 'claro' : 'auto'))
  return { pref, proximo }
}
