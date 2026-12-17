/**
 * Perfil do investidor compartilhado pelas telas (Configurações, Simulador, Aporte, Painel).
 * Gravação com espera curta (debounce) para não salvar a cada tecla. Preferências antigas do navegador
 * (v0.7/v0.8) são removidas: agora valem em todos os dispositivos (revisão do ChatGPT, v0.8.1).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { repositorio, type PerfilInvestidor } from './repositorioCarteira'

const CHAVES_ANTIGAS = ['werner-simulador-premissas', 'werner-simulador-premissas-v2', 'werner-aporte-preferencias', 'werner-aporte-preferencias-v2']

export function usePerfil() {
  const [perfil, setPerfil] = useState<PerfilInvestidor | null>(null)
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'salvando' | 'salvo' | 'erro'>('carregando')
  const [erro, setErro] = useState<string | null>(null)
  const pendente = useRef<Partial<PerfilInvestidor>>({})
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!repositorio) return
    repositorio.obterPerfil().then((p) => { setPerfil(p); setEstado('pronto') }).catch((e: Error) => { setErro(e.message); setEstado('erro') })
    try { CHAVES_ANTIGAS.forEach((k) => localStorage.removeItem(k)) } catch { /* navegador sem localStorage */ }
  }, [])

  const gravar = useCallback(async () => {
    const mud = pendente.current; pendente.current = {}
    if (!Object.keys(mud).length || !repositorio) return
    setEstado('salvando')
    try { await repositorio.salvarPerfil(mud); setEstado('salvo'); setErro(null) } catch (e) { setErro((e as Error).message); setEstado('erro') }
  }, [])

  /** Atualiza na tela na hora e grava depois de 800 ms sem novas mudanças. */
  const atualizar = useCallback((mud: Partial<PerfilInvestidor>, imediato = false) => {
    setPerfil((p) => (p ? { ...p, ...mud } : p))
    pendente.current = { ...pendente.current, ...mud }
    if (timer.current) clearTimeout(timer.current)
    if (imediato) void gravar(); else timer.current = setTimeout(() => void gravar(), 800)
  }, [gravar])

  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); void gravar() } }, [gravar])
  return { perfil, atualizar, estado, erro }
}
