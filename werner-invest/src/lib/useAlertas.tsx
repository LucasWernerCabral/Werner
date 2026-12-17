/**
 * Alertas compartilhados pelo app (sino no cabeçalho e página Alertas).
 * Atualiza ao abrir o app, ao trocar de tela e depois de alterações relevantes (evento "werner:alterado").
 * Processamento em segundo plano fica para a Fase 07 (revisão do ChatGPT, v0.8.1).
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { alertaAtivo, gerarAlertas, sincronizarAlertas, type AlertaGravado } from './alertas'
import { apurarIR } from './apuracaoIR'
import { repositorio } from './repositorioCarteira'

export const EVENTO_ALTERADO = 'werner:alterado'
/** Chame depois de gravar algo que pode mudar os alertas. */
export const avisarAlteracao = () => window.dispatchEvent(new Event(EVENTO_ALTERADO))

type Estado = {
  alertas: AlertaGravado[]; naoLidos: number; ativos: number; carregando: boolean; erro: string | null
  atualizar: () => Promise<void>
  marcarLido: (id: string, lido?: boolean) => Promise<void>
  adiar: (id: string, dias: number) => Promise<void>
  conferir: (id: string) => Promise<void>
}
const Ctx = createContext<Estado | null>(null)

export async function sincronizarAgora(): Promise<AlertaGravado[]> {
  const r = repositorio
  if (!r) return []
  const hoje = new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD no fuso do aparelho
  const cs = await r.listarCarteiras()
  const partes = await Promise.all(cs.map(async (c) => {
    const [operacoes, eventos, transferencias, proventos, recebimentos, importacoes] = await Promise.all([
      r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id), r.listarProventos(c.id), r.listarRecebimentos(c.id), r.listarImportacoes(c.id)])
    return { id: c.id, nome: c.nome, operacoes, eventos, transferencias, proventos, recebimentos, importacoes }
  }))
  const [ativos, saldo, controles, reversoes, perfil, retencoes, gravados] = await Promise.all([
    r.listarAtivosCadastro(), r.obterSaldoFiscalInicial(), r.listarControlesApuracao(), r.listarReversoes(), r.obterPerfil(), r.listarRetencoesEtfRf(), r.listarAlertas()])
  const meses = apurarIR(partes.flatMap((p) => p.operacoes), { eventos: partes.flatMap((p) => p.eventos), transferencias: partes.flatMap((p) => p.transferencias) },
    { classesEtf: Object.fromEntries(ativos.filter((a) => a.tipo_ativo === 'etf').map((a) => [a.ticker, a.classe_etf])), units: Object.fromEntries(ativos.map((a) => [a.ticker, a.unit])), saldoInicial: saldo, controles, retencoesEtfRf: retencoes })
  const candidatos = gerarAlertas({
    hoje, carteiras: partes, meses, reversoes, perfil,
    emissorDe: Object.fromEntries(ativos.map((a) => [a.ticker, a.emissor ? (a.emissor.nome_curto || a.emissor.razao_social) + ` (CNPJ ${a.emissor.cnpj})` : null])),
  })
  const mud = sincronizarAlertas(gravados, candidatos, new Date().toISOString())
  if (mud.inserir.length || mud.atualizar.length) { await r.aplicarAlertas(mud); return r.listarAlertas() }
  return gravados
}

export function AlertasProvider({ children }: { children: ReactNode }) {
  const [alertas, setAlertas] = useState<AlertaGravado[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const { pathname } = useLocation()
  const rodando = useRef<Promise<void> | null>(null)

  const atualizar = useCallback(async () => {
    if (rodando.current) return rodando.current
    rodando.current = (async () => {
      try { setAlertas(await sincronizarAgora()); setErro(null) } catch (e) { setErro((e as Error).message) } finally { setCarregando(false); rodando.current = null }
    })()
    return rodando.current
  }, [])

  useEffect(() => { void atualizar() }, [pathname, atualizar])
  useEffect(() => {
    const f = () => void atualizar()
    window.addEventListener(EVENTO_ALTERADO, f)
    return () => window.removeEventListener(EVENTO_ALTERADO, f)
  }, [atualizar])

  const mudar = useCallback(async (id: string, mud: Parameters<NonNullable<typeof repositorio>['atualizarAlerta']>[1]) => {
    if (!repositorio) return
    await repositorio.atualizarAlerta(id, mud)
    setAlertas(await repositorio.listarAlertas())
  }, [])

  const agora = new Date().toISOString()
  const ativos = alertas.filter((a) => alertaAtivo(a, agora))
  const valor: Estado = {
    alertas, carregando, erro, atualizar,
    ativos: ativos.length, naoLidos: ativos.filter((a) => !a.lido_em).length,
    marcarLido: (id, lido = true) => mudar(id, { lido_em: lido ? new Date().toISOString() : null }),
    adiar: (id, dias) => mudar(id, { adiado_ate: dias > 0 ? new Date(Date.now() + dias * 86400000).toISOString() : null }),
    conferir: (id) => mudar(id, { status: 'resolvido', resolvido_em: new Date().toISOString(), lido_em: new Date().toISOString() }),
  }
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

export function useAlertas(): Estado {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAlertas fora do AlertasProvider')
  return v
}
