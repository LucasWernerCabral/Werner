/**
 * Configurações (Fase 01, v0.8.1): perfil do investidor no Supabase (vale em todos os dispositivos) e cópia de segurança.
 * Implementação: Claude · Especificação: ChatGPT (ordem aprovada na revisão da v0.8.0).
 */
import { useState } from 'react'
import { PARAMETROS_COMPAT_PADRAO } from '../lib/compatibilidade'
import { PARAMETROS_APORTE_PADRAO } from '../lib/aporteInteligente'
import { usePerfil } from '../lib/usePerfil'
import { repositorio } from '../lib/repositorioCarteira'
import { CLASSES, ROTULO_CLASSE, somaMetas, type Classe } from '../lib/aporte'
import { avaliarSenha, backupSimples, lerBackup, protegerBackup } from '../lib/backup'
import { PARAMETROS_PADRAO, type ParametrosAlertas } from '../lib/alertas'

const num = (v: string) => { const n = Number(v.replace(',', '.')); return v.trim() === '' || !Number.isFinite(n) ? null : n }

export function Configuracoes() {
  const { perfil, atualizar, estado, erro } = usePerfil()
  const [metas, setMetas] = useState<Record<Classe, string> | null>(null)
  const [backup, setBackup] = useState<string | null>(null)
  const [modo, setModo] = useState<'protegido' | 'simples'>('protegido')
  const [senha, setSenha] = useState('')
  const [senha2, setSenha2] = useState('')
  const [cienteSimples, setCienteSimples] = useState(false)
  const [verif, setVerif] = useState<string | null>(null)
  const [senhaVerif, setSenhaVerif] = useState('')

  if (!repositorio) return <div className="alerta atencao">As configurações precisam do Supabase configurado (passo 3 do PASSO-A-PASSO).</div>
  if (!perfil) return <p className="suave">{erro ? `Erro ao carregar: ${erro}` : 'Carregando…'}</p>

  const m = metas ?? (Object.fromEntries(CLASSES.map((c) => [c, String(perfil.metas_alocacao[c] ?? 0)])) as Record<Classe, string>)
  const metasNum = Object.fromEntries(CLASSES.map((c) => [c, num(m[c]) ?? 0])) as Record<Classe, number>
  const soma = somaMetas(metasNum)
  const mudarMeta = (c: Classe, v: string) => {
    const n = { ...m, [c]: v }; setMetas(n)
    const nn = Object.fromEntries(CLASSES.map((k) => [k, num(n[k]) ?? 0])) as Record<Classe, number>
    if (Math.abs(somaMetas(nn) - 100) < 0.001) atualizar({ metas_alocacao: nn })
  }
  const idadeOk = (i: number | null, f: number | null) => i !== null && f !== null && i >= 14 && f > i && f <= 100 && f >= 30

  async function juntarDados() {
    const r = repositorio!
    const cs = await r.listarCarteiras()
    const porCarteira = await Promise.all(cs.map(async (c) => ({
      carteira: c, operacoes: await r.listarOperacoes(c.id), proventos: await r.listarProventos(c.id), recebimentos: await r.listarRecebimentos(c.id),
      eventos: await r.listarEventos(c.id), transferencias: await r.listarTransferencias(c.id), importacoes: await r.listarImportacoes(c.id),
    })))
    return {
      versao_app: '0.8.2', aviso: 'Cópia pessoal dos seus dados. Guarde em local seguro e nunca publique no GitHub.',
      perfil: await r.obterPerfil(), ativos: await r.listarAtivosCadastro(), saldo_fiscal_inicial: await r.obterSaldoFiscalInicial(),
      controles_apuracao: await r.listarControlesApuracao(), retencoes_etf_rf: await r.listarRetencoesEtfRf(), carteiras: porCarteira,
    }
  }

  const problemaSenha = modo === 'protegido' ? (avaliarSenha(senha) ?? (senha !== senha2 ? 'As senhas não conferem.' : null)) : (!cienteSimples ? 'Confirme o aviso de privacidade.' : null)

  async function baixarBackup() {
    if (problemaSenha) { setBackup(problemaSenha); return }
    setBackup(modo === 'protegido' ? 'Protegendo com a senha (pode levar alguns segundos)…' : 'Preparando…')
    try {
      const dados = await juntarDados()
      const arq = modo === 'protegido' ? await protegerBackup(dados, senha) : backupSimples(dados)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([JSON.stringify(arq)], { type: 'application/json' }))
      a.download = `werner-invest-backup-${new Date().toISOString().slice(0, 10)}${modo === 'protegido' ? '-protegido' : ''}.json`; a.click(); URL.revokeObjectURL(a.href)
      setBackup(`Cópia ${modo === 'protegido' ? 'protegida' : 'simples'} gerada com ${dados.carteiras.length} carteira(s).${modo === 'protegido' ? ' Sem a senha, ninguém (nem você) consegue abrir: guarde-a num gerenciador de senhas.' : ''}`)
      setSenha(''); setSenha2('')
    } catch (e) { setBackup(`Erro: ${(e as Error).message}`) }
  }

  async function verificar(arquivo: File | undefined) {
    if (!arquivo) return
    setVerif('Verificando…')
    try {
      const { conteudo, protegido, gerado_em } = await lerBackup(await arquivo.text(), senhaVerif || undefined)
      const c = conteudo as { carteiras?: { operacoes?: unknown[] }[] }
      const ops = (c.carteiras ?? []).reduce((t, x) => t + (x.operacoes?.length ?? 0), 0)
      setVerif(`Cópia ${protegido ? 'protegida' : 'simples'} de ${new Date(gerado_em).toLocaleString('pt-BR')} íntegra: ${c.carteiras?.length ?? 0} carteira(s), ${ops} operação(ões). A restauração automática virá quando o Supabase estiver ativo.`)
    } catch (e) { setVerif((e as Error).message) }
  }

  const par: ParametrosAlertas = { ...PARAMETROS_PADRAO, ...(perfil.parametros_alertas ?? {}) }
  const pc = { ...PARAMETROS_COMPAT_PADRAO, ...(perfil.parametros_compatibilidade ?? {}) }
  const pa = { ...PARAMETROS_APORTE_PADRAO, ...(perfil.parametros_aporte ?? {}) }
  const mudarPar = (k: keyof ParametrosAlertas, v: string, min: number, max: number) => {
    const n = num(v); if (n !== null && n >= min && n <= max) atualizar({ parametros_alertas: { ...par, [k]: n } })
  }

  return (
    <div className="pilha configuracoes">
      <div className="alerta info">Estas preferências ficam no seu perfil, protegidas por login, e valem no PC, no iPad e no celular.
        {estado === 'salvando' && ' Salvando…'}{estado === 'salvo' && ' Salvo.'}{estado === 'erro' && erro && ` Erro ao salvar: ${erro}`}</div>

      <div className="grade-2">
        <section className="cartao form-sim">
          <h2>Perfil do investidor</h2>
          <label>Nome<input maxLength={80} value={perfil.nome ?? ''} onChange={(e) => atualizar({ nome: e.target.value || null })} /></label>
          <div className="duas">
            <label>Idade atual<input type="number" min={14} max={100} value={perfil.idade_inicial ?? ''}
              onChange={(e) => { const v = num(e.target.value); if (idadeOk(v, perfil.idade_meta)) atualizar({ idade_inicial: v }) }} /></label>
            <label>Idade meta<input type="number" min={30} max={100} value={perfil.idade_meta ?? ''}
              onChange={(e) => { const v = num(e.target.value); if (idadeOk(perfil.idade_inicial, v)) atualizar({ idade_meta: v }) }} /></label>
          </div>
          <label>Aporte mensal planejado (R$)<input type="number" min={0} step={50} value={perfil.aporte_mensal}
            onChange={(e) => { const v = num(e.target.value); if (v !== null && v >= 0) atualizar({ aporte_mensal: v }) }} /></label>
          <label>Perfil de risco<input value="Extremamente conservador" readOnly aria-readonly /></label>
          <p className="suave">Sem day trade e sem alavancagem. A plataforma é somente consultiva: nunca compra, vende ou movimenta dinheiro.</p>
        </section>

        <section className="cartao form-sim">
          <h2>Metas de alocação e reserva</h2>
          <div className="duas">
            {CLASSES.map((c) => <label key={c}>{ROTULO_CLASSE[c]} (%)<input type="number" min={0} max={100} step={5} value={m[c]} onChange={(e) => mudarMeta(c, e.target.value)} /></label>)}
            <label>Limite por ativo (%)<input type="number" min={1} max={100} value={perfil.limite_por_ativo}
              onChange={(e) => { const v = num(e.target.value); if (v !== null && v > 0 && v <= 100) atualizar({ limite_por_ativo: v }) }} /></label>
          </div>
          <p className={Math.abs(soma - 100) > 0.001 ? 'alerta atencao' : 'suave'}>Soma: {soma.toFixed(1).replace('.', ',')}%{Math.abs(soma - 100) > 0.001 ? ' — só é salvo quando fechar 100%.' : ' (padrão aprovado: 80% renda fixa, 10% ações, 5% FIIs, 5% ETFs).'}</p>
          <label>Meta da reserva de emergência (R$)<input type="number" min={0} step={500} value={perfil.reserva_meta ?? ''}
            onChange={(e) => { const v = num(e.target.value); if (v === null || v >= 0) atualizar({ reserva_meta: v }) }} /></label>
          <p className="suave">A reserva fica fora das metas: o Aporte do mês completa a reserva antes de investir.</p>
        </section>
      </div>

      <div className="grade-2">
        <section className="cartao form-sim">
          <h2>Saldos informados</h2>
          <p className="suave">A plataforma não lê contas bancárias. Informe os saldos para o Aporte do mês e para os alertas de reserva, concentração e classes
            (sem o saldo de renda fixa, esses alertas não são calculados).</p>
          <label>Saldo atual da reserva de emergência (R$)<input type="number" min={0} step={100} value={perfil.reserva_saldo ?? ''}
            onChange={(e) => { const v = num(e.target.value); if (v === null || v >= 0) atualizar({ reserva_saldo: v }) }} /></label>
          <label>Saldo em renda fixa, fora a reserva (R$)<input type="number" min={0} step={100} value={perfil.saldo_renda_fixa ?? ''}
            onChange={(e) => { const v = num(e.target.value); if (v === null || v >= 0) atualizar({ saldo_renda_fixa: v }) }} /></label>
        </section>
        <section className="cartao form-sim">
          <h2>Prazos dos alertas</h2>
          <p className="suave">Prazos de acompanhamento, não prazos legais.</p>
          <div className="duas">
            <label>Trânsito de custódia (dias úteis)<input type="number" min={1} max={30} value={par.dias_transito} onChange={(e) => mudarPar('dias_transito', e.target.value, 1, 30)} /></label>
            <label>Tolerância de proventos (dias úteis)<input type="number" min={0} max={30} value={par.tolerancia_proventos} onChange={(e) => mudarPar('tolerancia_proventos', e.target.value, 0, 30)} /></label>
            <label>Aviso de DARF (dias úteis antes)<input type="number" min={1} max={20} value={par.dias_aviso_darf} onChange={(e) => mudarPar('dias_aviso_darf', e.target.value, 1, 20)} /></label>
            <label>Limite por emissor (%)<input type="number" min={1} max={100} value={par.limite_por_emissor} onChange={(e) => mudarPar('limite_por_emissor', e.target.value, 1, 100)} /></label>
            <label>Tolerância por classe (pontos)<input type="number" min={1} max={50} value={par.tolerancia_classe} onChange={(e) => mudarPar('tolerancia_classe', e.target.value, 1, 50)} /></label>
          </div>
        </section>
      </div>

      <div className="grade-2">
        <section className="cartao form-sim">
          <h2>Compatibilidade com a carteira</h2>
          <p className="suave">Parâmetros iniciais aprovados para revisão; ainda sem backtesting. Limites sobre a renda variável.</p>
          <div className="duas">
            {([['limite_ativo_pct', 'Limite por ativo (%)', 1, 100], ['limite_emissor_pct', 'Limite por emissor (%)', 1, 100], ['limite_setor_pct', 'Limite por setor (%)', 1, 100],
              ['limite_grupo_pct', 'Limite por grupo econômico (%)', 1, 100], ['base_minima_concentracao', 'Carteira em formação até (R$)', 0, 1000000],
              ['limite_aumento_vol_relativo_pct', 'Aumento relativo de volatilidade (%)', 1, 100], ['taxa_b3_pct', 'Taxa B3 estimada (% do valor)', 0, 1],
              ['defasagem_max_pregoes', 'Cotação válida por (pregões)', 1, 10]] as const).map(([k, rot, min, max]) => (
              <label key={k}>{rot}<input type="number" min={min} max={max} step={k === 'taxa_b3_pct' ? 0.001 : 1} value={pc[k]}
                onChange={(e) => { const n = num(e.target.value); if (n !== null && n >= min && n <= max) atualizar({ parametros_compatibilidade: { ...pc, [k]: n } }) }} /></label>
            ))}
          </div>
        </section>
        <section className="cartao form-sim">
          <h2>Aporte Inteligente</h2>
          <p className="suave">Simulação experimental: nunca compra, nunca vende, nunca envia ordem.</p>
          <div className="duas">
            <label>Máximo de ativos por mês
              <select value={pa.ativos_maximo} onChange={(e) => atualizar({ parametros_aporte: { ...pa, ativos_maximo: Number(e.target.value), ativos_preferencial: 1 } })}>
                <option value={1}>1</option><option value={2}>2 (só com benefício demonstrável)</option>
              </select></label>
            <label>Corretagem e outros custos por ordem (R$)<input type="number" min={0} max={100} step={0.5} value={pa.custo_fixo_por_ordem}
              onChange={(e) => { const n = num(e.target.value); if (n !== null && n >= 0 && n <= 100) atualizar({ parametros_aporte: { ...pa, custo_fixo_por_ordem: n } }) }} /></label>
            <label>Benefício mínimo para dois ativos (% de redução do HHI)<input type="number" min={1} max={90} value={pa.beneficio_minimo_hhi_pct}
              onChange={(e) => { const n = num(e.target.value); if (n !== null && n >= 1 && n <= 90) atualizar({ parametros_aporte: { ...pa, beneficio_minimo_hhi_pct: n } }) }} /></label>
          </div>
          <label className="linha-check"><input type="checkbox" checked={pa.reinvestir_dividendos} onChange={(e) => atualizar({ parametros_aporte: { ...pa, reinvestir_dividendos: e.target.checked } })} />
            Reinvestir dividendos (somar ao aporte os proventos já recebidos e disponíveis)</label>
        </section>
      </div>

      <section className="cartao form-sim">
        <h2>Cópia de segurança</h2>
        <p className="suave">Gera no seu aparelho um arquivo com tudo o que está cadastrado (carteiras, operações, proventos, eventos, transferências, importações,
          cadastro de ativos, controles do IR e perfil). Nada é enviado a servidor; credenciais nunca entram no arquivo. Nunca publique a cópia no GitHub.</p>
        <div className="segmentado" role="tablist" aria-label="Tipo de cópia">
          <button role="tab" aria-selected={modo === 'protegido'} className={modo === 'protegido' ? 'ativo' : ''} onClick={() => setModo('protegido')}>Protegida por senha (recomendada)</button>
          <button role="tab" aria-selected={modo === 'simples'} className={modo === 'simples' ? 'ativo' : ''} onClick={() => setModo('simples')}>JSON simples</button>
        </div>
        {modo === 'protegido' ? (
          <div className="duas">
            <label>Senha da cópia<input type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
            <label>Repita a senha<input type="password" autoComplete="new-password" value={senha2} onChange={(e) => setSenha2(e.target.value)} /></label>
          </div>
        ) : (
          <label className="linha-check"><input type="checkbox" checked={cienteSimples} onChange={(e) => setCienteSimples(e.target.checked)} />
            Entendo que o arquivo simples fica legível para qualquer pessoa que o abrir.</label>
        )}
        <p className="suave">{modo === 'protegido' ? 'AES-256-GCM com chave derivada da senha (PBKDF2-SHA-256), feito no navegador. A senha não é guardada: se perdê-la, a cópia não abre.' : ''}
          {problemaSenha && (senha || modo === 'simples') ? ` ${problemaSenha}` : ''}</p>
        <div><button className="btn-primario" onClick={baixarBackup} disabled={!!problemaSenha}>Baixar cópia dos meus dados</button></div>
        {backup && <p className="suave">{backup}</p>}
        <h3>Verificar uma cópia</h3>
        <div className="duas">
          <label>Senha (se protegida)<input type="password" autoComplete="off" value={senhaVerif} onChange={(e) => setSenhaVerif(e.target.value)} /></label>
          <label>Arquivo<input type="file" accept="application/json,.json" onChange={(e) => void verificar(e.target.files?.[0])} /></label>
        </div>
        {verif && <p className="suave">{verif}</p>}
      </section>
    </div>
  )
}
