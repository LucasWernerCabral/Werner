import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Big from 'big.js'
import { MODULOS } from '../lib/modulos'
import { Icon } from '../components/Icon'
import { calcularCarteira, resumirCarteira, ROTULO_ATIVO, type TipoAtivo } from '../lib/carteira'
import { resumirProventos } from '../lib/proventos'
import { PERFIL_PADRAO, repositorio, type PerfilInvestidor } from '../lib/repositorioCarteira'
import { usePerfil } from '../lib/usePerfil'
import { METAS } from '../lib/simulador'
import { brl } from '../lib/formato'
import { MercadoResumo } from './Mercado'

// Só números calculados do que está cadastrado; o que depende de cotação (Fase 03) segue como "—".
type Ind = { titulo: string; valor: string; rodape: string }
type Dados = { indicadores: Ind[]; distribuicao: { tipo: TipoAtivo; custo: Big; pct: number }[] }

const SEM: Ind[] = [
  { titulo: 'Total investido', valor: '—', rodape: 'sem dados' }, { titulo: 'Resultado realizado', valor: '—', rodape: 'sem dados' },
  { titulo: 'Dividendos no ano', valor: '—', rodape: 'sem dados' }, { titulo: 'Renda passiva média/mês', valor: '—', rodape: 'sem dados' },
  { titulo: 'A receber (anunciado)', valor: '—', rodape: 'sem dados' }, { titulo: 'Meta de renda', valor: '—', rodape: 'sem dados' },
  { titulo: 'Patrimônio a mercado', valor: '—', rodape: 'precisa de cotação (Fase 03)' }, { titulo: 'Rentabilidade acumulada', valor: '—', rodape: 'precisa de cotação (Fase 03)' },
]

async function carregar(): Promise<Dados | null> {
  if (!repositorio) return null
  const r = repositorio
  const cs = await r.listarCarteiras()
  const partes = await Promise.all(cs.map((c) => Promise.all([r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id), r.listarProventos(c.id), r.listarRecebimentos(c.id)])))
  const ops = partes.flatMap((x) => x[0])
  if (!ops.length) return null
  const res = resumirCarteira(calcularCarteira(ops, { eventos: partes.flatMap((x) => x[1]), transferencias: partes.flatMap((x) => x[2]) }).posicoes)
  const hoje = new Date().toISOString().slice(0, 10)
  const pv = resumirProventos(partes.flatMap((x) => x[3]), partes.flatMap((x) => x[4]), hoje)
  const media = pv.media12.toNumber()
  const meta = METAS.find((m) => m > media) ?? METAS[METAS.length - 1]
  const distribuicao = (Object.entries(res.porTipo) as [TipoAtivo, Big][])
    .map(([tipo, custo]) => ({ tipo, custo, pct: res.custo.gt(0) ? custo.div(res.custo).times(100).toNumber() : 0 }))
    .sort((a, b) => b.pct - a.pct)
  return {
    distribuicao,
    indicadores: [
      { titulo: 'Total investido', valor: brl(res.custo), rodape: `custo de ${res.abertas.length} posição(ões) aberta(s)` },
      { titulo: 'Resultado realizado', valor: brl(res.realizado), rodape: 'vendas, antes do IR' },
      { titulo: 'Dividendos no ano', valor: brl(pv.recebidoAno.liquido), rodape: 'créditos líquidos recebidos' },
      { titulo: 'Renda passiva média/mês', valor: brl(pv.media12), rodape: 'líquida, últimos 12 meses' },
      { titulo: 'A receber (anunciado)', valor: brl(pv.totalAReceber), rodape: `${pv.aReceber.length} pagamento(s) anunciado(s)` },
      { titulo: 'Meta de renda', valor: `${Math.min(100, (media / meta) * 100).toFixed(0)}%`, rodape: `da meta de ${brl(meta)}/mês` },
      SEM[6], SEM[7],
    ],
  }
}

function linhasPerfil(p: PerfilInvestidor | null): [string, string][] {
  const pf = p ?? PERFIL_PADRAO
  const m = pf.metas_alocacao
  return [
    ['Perfil', 'Extremamente conservador'], ['Aporte mensal', brl(pf.aporte_mensal)],
    ['Idade atual → meta', `${pf.idade_inicial ?? '?'} → ${pf.idade_meta ?? '?'} anos`],
    ['Horizonte', pf.idade_inicial && pf.idade_meta ? `${pf.idade_meta - pf.idade_inicial} anos` : '—'],
    ['Alocação alvo', `RF ${m.rf}% · ações ${m.acao}% · FII ${m.fii}% · ETF ${m.etf}%${m.bdr ? ` · BDR ${m.bdr}%` : ''}`],
    ['Day trade / alavancagem', 'Não permitidos'],
  ]
}

export function Painel() {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState(false)
  useEffect(() => { carregar().then(setDados).catch(() => setErro(true)) }, [])
  const indicadores = dados?.indicadores ?? SEM
  const { perfil } = usePerfil()

  return (
    <div className="pilha">
      <div className="alerta info">
        {dados ? 'Indicadores calculados do que está cadastrado em todas as suas carteiras (custo de aquisição). Valores a mercado e rentabilidade aparecem quando as cotações forem ligadas (Fase 03).'
          : 'Os indicadores aparecem como “—” até você cadastrar operações na Carteira. Valores a mercado dependem das cotações (Fase 03). Nenhum número é inventado.'}
        {erro && ' Não foi possível carregar a carteira agora.'}
      </div>

      <MercadoResumo />

      <section className="grade-kpi">
        {indicadores.map((t) => (
          <div key={t.titulo} className="cartao kpi">
            <span className="kpi-titulo">{t.titulo}</span>
            <strong className="kpi-valor">{t.valor}</strong>
            <span className="kpi-rodape">{t.rodape}</span>
          </div>
        ))}
      </section>

      {dados && dados.distribuicao.length > 0 && (
        <section className="cartao">
          <h2>Distribuição por tipo (custo)</h2>
          <ul className="barras-dist">
            {dados.distribuicao.map((d) => (
              <li key={d.tipo} title={`${ROTULO_ATIVO[d.tipo]}: ${brl(d.custo)} (${d.pct.toFixed(1).replace('.', ',')}%)`}>
                <span className="rot">{ROTULO_ATIVO[d.tipo]}</span>
                <span className="trilho"><span className="barra" style={{ width: `${Math.max(d.pct, 1)}%` }} /></span>
                <span className="val">{d.pct.toFixed(1).replace('.', ',')}% · {brl(d.custo)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grade-2">
        <section className="cartao">
          <h2>Perfil do investidor <Link className="link-discreto" to="/configuracoes">editar</Link></h2>
          <dl className="lista-def">
            {linhasPerfil(perfil).map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
          </dl>
        </section>
        <section className="cartao">
          <h2>Módulos</h2>
          <ul className="lista-modulos">
            {MODULOS.filter((m) => m.rota !== '/').map((m) => (
              <li key={m.rota}>
                <Link to={m.rota}><Icon nome={m.icone} size={18} /> {m.titulo}</Link>
                <span className="etiqueta">{m.fase}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
