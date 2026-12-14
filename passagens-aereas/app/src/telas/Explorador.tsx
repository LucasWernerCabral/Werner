import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { br, hojeMaceio, somarDias, ultimoDiaDoMes } from '../../../supabase/functions/_shared/datas.ts';
import { CONTINENTES } from '../../../supabase/functions/_shared/destinos.ts';
import { rankear, type CriterioRanking } from '../../../supabase/functions/_shared/motor.ts';
import { CampoAeroporto, CSS_OFERTAS, SeloPreco, baixarOuCopiar, dataCurta, lugarDaOferta, ofertasParaCsv, reais } from '../componentes';
import { useApp } from '../contexto';
import type { Escopo, Oferta, ParametrosPesquisa, ResultadoPesquisa } from '../dados/motor';
import { Cabecalho, Icone, Vazio, mensagem } from '../ui';

const CRITERIOS: [CriterioRanking, string][] = [
  ['preco', 'Mais baratos'], ['continente', 'Por continente'], ['pais', 'Por país'], ['estado', 'Por estado brasileiro'],
  ['direto', 'Com voo direto'], ['tempo', 'Menor tempo de viagem'], ['custo_beneficio', 'Melhor custo-benefício'], ['orcamento', 'Dentro do orçamento'],
];

export function Explorador() {
  const { repo, prefs, avisar, ir, receber } = useApp();
  const hoje = hojeMaceio();
  const prox = somarDias(hoje, 20).slice(0, 7);
  const [p, setP] = useState<ParametrosPesquisa>({
    modalidade: 'exploratoria', origens: [prefs.origem_padrao], destinos: [], adultos: prefs.adultos_padrao, escopo: 'ambos',
    periodoInicio: prox + '-01' < hoje ? somarDias(hoje, 1) : prox + '-01', periodoFim: ultimoDiaDoMes(prox), duracaoMin: 7, duracaoMax: 10, continentes: [],
  });
  const [incluirProximos, setIncluirProximos] = useState(false);
  const [r, setR] = useState<ResultadoPesquisa | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [criterio, setCriterio] = useState<CriterioRanking>('preco');
  const [aba, setAba] = useState<'nacional' | 'internacional'>('nacional');
  const [busca, setBusca] = useState('');
  const set = (x: Partial<ParametrosPesquisa>) => setP((a) => ({ ...a, ...x }));

  async function explorar(par: ParametrosPesquisa) {
    setErro(''); setOcupado(true);
    try {
      const origens = incluirProximos ? [...new Set([...par.origens, ...prefs.aeroportos_proximos])] : par.origens;
      const res = await repo.pesquisar({ ...par, origens, modalidade: 'exploratoria' });
      setR(res);
      if (par.escopo === 'internacional') setAba('internacional'); else setAba('nacional');
    } catch (e) { setErro(mensagem(e)); }
    setOcupado(false);
  }

  useEffect(() => {
    const e = receber('pesquisa');
    if (e && e.parametros.modalidade === 'exploratoria') { const par = { ...p, ...e.parametros }; setP(par); if (e.rodar) explorar(par); return; }
    // reabre a última exploração
    (async () => {
      const ult = (await repo.pesquisasRecentes(10)).find((x) => x.parametros.modalidade === 'exploratoria');
      if (ult) { const res = await repo.resultadoDaPesquisa(ult.id); if (res) { setR(res); setP((a) => ({ ...a, ...res.parametros })); } }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const separadas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const l = (r?.ofertas ?? []).filter((o) => !t || (o.destinoNome + ' ' + o.destino + ' ' + lugarDaOferta(o)).toLowerCase().includes(t));
    return { nacional: l.filter((o) => o.nacional), internacional: l.filter((o) => !o.nacional) };
  }, [r, busca]);
  const grupos = useMemo(() => rankear(separadas[aba], criterio, p.orcamentoPorPessoa), [separadas, aba, criterio, p.orcamentoPorPessoa]);

  function enviar(ev: FormEvent) { ev.preventDefault(); explorar(p); }
  const escopos: [Escopo, string][] = [['ambos', 'Brasil e exterior'], ['nacional', 'Só Brasil'], ['internacional', 'Só exterior']];

  return (
    <>
      <style>{CSS_OFERTAS + CSS_RANKING}</style>
      <Cabecalho titulo="Explorador de destinos" texto="Informe só de onde sai e quando pode viajar. Aparecem todos os destinos encontrados, do mais barato ao mais caro, separados em Brasil e exterior. Os preços vêm do Google, com as datas que ele sugere dentro do período, e da Aviasales." />
      <form className="card" onSubmit={enviar} style={{ marginBottom: 16 }}>
        <div className="linha">
          <CampoAeroporto rotulo="Saindo de" valor={p.origens[0]} aoMudar={(v) => set({ origens: [v] })} />
          <label className="campo"><span>Disponível de</span><input type="date" value={p.periodoInicio} min={hoje} onChange={(e) => set({ periodoInicio: e.target.value })} required /></label>
          <label className="campo"><span>Até</span><input type="date" value={p.periodoFim} min={p.periodoInicio} onChange={(e) => set({ periodoFim: e.target.value })} required /></label>
        </div>
        <div className="linha">
          <label className="campo"><span>Mínimo de dias</span><input type="number" min={1} max={60} value={p.duracaoMin ?? ''} onChange={(e) => set({ duracaoMin: Number(e.target.value) })} /></label>
          <label className="campo"><span>Máximo de dias</span><input type="number" min={1} max={60} value={p.duracaoMax ?? ''} onChange={(e) => set({ duracaoMax: Number(e.target.value) })} /></label>
          <label className="campo"><span>Adultos</span><input type="number" min={1} max={9} value={p.adultos} onChange={(e) => set({ adultos: Number(e.target.value) })} /></label>
          <label className="campo"><span>Até quanto por pessoa (opcional)</span><input type="number" min={0} step={50} value={p.orcamentoPorPessoa ?? ''} placeholder="R$" onChange={(e) => set({ orcamentoPorPessoa: e.target.value ? Number(e.target.value) : undefined })} /></label>
        </div>
        <div className="campo"><span>Para onde</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {escopos.map(([v, n]) => <button key={v} type="button" className={'btn peq' + (p.escopo === v ? ' pri' : '')} aria-pressed={p.escopo === v} onClick={() => set({ escopo: v })}>{n}</button>)}
          </div>
        </div>
        {p.escopo !== 'nacional' && (
          <div className="campo"><span>Continentes (nenhum marcado = todos)</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {CONTINENTES.map((c) => { const on = (p.continentes ?? []).includes(c); return <button key={c} type="button" className={'btn peq' + (on ? ' pri' : '')} aria-pressed={on} onClick={() => set({ continentes: on ? (p.continentes ?? []).filter((x) => x !== c) : [...(p.continentes ?? []), c] })}>{c}</button>; })}
            </div>
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, margin: '4px 0 14px' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={p.maxEscalas === 0} onChange={(e) => set({ maxEscalas: e.target.checked ? 0 : undefined })} />Só voos diretos</label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={incluirProximos} onChange={(e) => setIncluirProximos(e.target.checked)} />Incluir aeroportos próximos ({prefs.aeroportos_proximos.join(', ') || 'nenhum'})</label>
        </div>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit" disabled={ocupado}><Icone nome="globo" />{ocupado ? 'Explorando…' : 'Explorar destinos'}</button>
      </form>

      {r && (
        <section>
          {r.avisos.map((a) => <div key={a} className="aviso"><Icone nome="info" />{a}</div>)}
          <p className="muted" style={{ fontSize: 14 }}>
            Saindo de {r.parametros.origens.join(', ')} · {br(r.parametros.periodoInicio ?? '')} a {br(r.parametros.periodoFim ?? '')} · {r.parametros.duracaoMin}–{r.parametros.duracaoMax} dias · {r.parametros.adultos} {r.parametros.adultos === 1 ? 'adulto' : 'adultos'}
          </p>
          <div className="abas" role="tablist">
            <button type="button" role="tab" aria-selected={aba === 'nacional'} onClick={() => setAba('nacional')}>Brasil ({separadas.nacional.length})</button>
            <button type="button" role="tab" aria-selected={aba === 'internacional'} onClick={() => setAba('internacional')}>Exterior ({separadas.internacional.length})</button>
          </div>
          <div className="filtros">
            <select value={criterio} onChange={(e) => setCriterio(e.target.value as CriterioRanking)} aria-label="Ranking">{CRITERIOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Filtrar cidade ou país" style={{ minHeight: 40, borderRadius: 10, border: '1px solid var(--line)', padding: '0 10px', flex: '1 1 160px' }} />
            <button className="btn peq" type="button" onClick={async () => avisar(await baixarOuCopiar('destinos.csv', ofertasParaCsv(separadas[aba]), 'text/csv;charset=utf-8'))}><Icone nome="download" />Planilha</button>
            <button className="btn peq" type="button" onClick={() => ir('mapa')}><Icone nome="mapa" />Ver no mapa</button>
            <button className="btn peq" type="button" onClick={() => ir('tarefas', { tipo: 'tarefa', tarefa: { nome: 'Explorar destinos', parametros: { ...r.parametros } } })}><Icone nome="relogio" />Monitorar</button>
          </div>
          {grupos.every((g) => !g.ofertas.length) ? <section className="card"><Vazio icone="globo">Nenhum destino com esses critérios.</Vazio></section> : grupos.map((g) => g.ofertas.length > 0 && (
            <section className="card" key={g.titulo} style={{ marginBottom: 12 }}>
              {g.titulo && <h3 style={{ marginTop: 0 }}>{g.titulo}</h3>}
              <Ranking ofertas={g.ofertas} aoAbrir={(o) => ir('pesquisa', { tipo: 'pesquisa', rodar: true, parametros: { modalidade: 'tradicional', origens: [o.origem], destinos: [o.destino], ida: o.ida, volta: o.volta, adultos: o.adultos } })} />
            </section>
          ))}
        </section>
      )}
    </>
  );
}

export function Ranking({ ofertas, aoAbrir, rotuloAbrir = 'Conferir' }: { ofertas: Oferta[]; aoAbrir: (o: Oferta) => void; rotuloAbrir?: string }) {
  const [mais, setMais] = useState(30);
  const variasOrigens = new Set(ofertas.map((o) => o.origem)).size > 1;
  return (
    <>
      <ol className="ranking">
        {ofertas.slice(0, mais).map((o, i) => {
          return (
            <li key={o.chave}>
              <span className="pos">{i + 1}</span>
              <div className="info">
                <b>{o.destinoNome} <span className="muted" style={{ fontWeight: 400 }}>· {lugarDaOferta(o)}</span></b>
                <small>{dataCurta(o.ida)}{o.volta ? ` a ${dataCurta(o.volta)} · ${o.dias} dias` : ' · só ida'}{variasOrigens ? ` · sai de ${o.origem}` : ''}</small>
                <small>{o.companhia} · {o.escalas === 0 ? 'direto' : `${o.escalas} escala${o.escalas > 1 ? 's' : ''}`} · <SeloPreco tipo={o.tipoPreco} /></small>
              </div>
              <div className="valor">
                <b className="num">{reais(o.precoPorPessoa)}</b>
                <small className="muted">por pessoa</small>
              </div>
              <div className="acoes-r">
                <button className="btn peq" type="button" onClick={() => aoAbrir(o)} title="Ver os voos e o preço de agora para essas datas">{rotuloAbrir}</button>
                <a className="btn peq leve" href={o.link} target="_blank" rel="noopener" aria-label={`Comprar ${o.destinoNome}`}>Comprar <Icone nome="externo" tam={15} /></a>
              </div>
            </li>
          );
        })}
      </ol>
      {ofertas.length > mais && <button className="btn peq" type="button" style={{ marginTop: 10 }} onClick={() => setMais((m) => m + 50)}>Mostrar mais ({ofertas.length - mais})</button>}
    </>
  );
}

export const CSS_RANKING = `
.ranking{list-style:none;margin:0;padding:0;display:grid}
.ranking li{display:grid;grid-template-columns:28px minmax(0,1fr) auto;column-gap:12px;row-gap:8px;align-items:start;padding:12px 0;border-top:1px solid var(--line)}
.ranking li:first-child{border-top:0}
.ranking .pos{grid-row:1 / span 2;width:28px;height:28px;border-radius:50%;background:var(--soft);display:grid;place-items:center;font-size:13px;font-weight:600;color:var(--ink2)}
.ranking .info{min-width:0;display:grid;gap:2px}
.ranking .info b{overflow-wrap:anywhere}
.ranking .info small{color:var(--muted);font-size:13px}
.ranking .info .chip{font-size:11.5px;padding:1px 7px}
.ranking .valor{text-align:right;display:grid;gap:0;justify-items:end}
.ranking .valor b{font:700 18px var(--hf);white-space:nowrap}
.ranking .valor small{font-size:12px}
.ranking .acoes-r{grid-column:2 / span 2;display:flex;gap:8px;flex-wrap:wrap}
`;
