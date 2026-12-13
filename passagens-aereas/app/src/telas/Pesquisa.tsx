import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { classificar, NOME_OPORTUNIDADE } from '../../../supabase/functions/_shared/analise.ts';
import { hojeMaceio, somarDias } from '../../../supabase/functions/_shared/datas.ts';
import { custoBeneficio } from '../../../supabase/functions/_shared/motor.ts';
import { CampoAeroporto, CSS_OFERTAS, OfertaCartao, baixarOuCopiar, ofertasParaCsv, reais } from '../componentes';
import { useApp } from '../contexto';
import type { Modalidade, Oferta, ParametrosPesquisa, ResultadoPesquisa } from '../dados/motor';
import { Cabecalho, Icone, Vazio, mensagem } from '../ui';

const MODOS: [Modalidade, string][] = [
  ['tradicional', 'Ida e volta'], ['flexivel', 'Datas flexíveis'], ['multiplas_origens', 'Vários aeroportos de saída'],
  ['multiplos_destinos', 'Vários destinos'], ['open_jaw', 'Volta por outra cidade'],
];

const PROXIMOS = ['MCZ', 'REC', 'AJU', 'SSA'];

export function Pesquisa() {
  const { repo, prefs, avisar, ir, receber } = useApp();
  const hoje = hojeMaceio();
  const [p, setP] = useState<ParametrosPesquisa>({
    modalidade: 'tradicional', origens: [prefs.origem_padrao], destinos: [''], adultos: prefs.adultos_padrao,
    ida: somarDias(hoje, 30), volta: somarDias(hoje, 37), periodoInicio: somarDias(hoje, 15), periodoFim: somarDias(hoje, 75), duracaoMin: 5, duracaoMax: 10,
  });
  const [r, setR] = useState<ResultadoPesquisa | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [ordem, setOrdem] = useState<'preco' | 'tempo' | 'escalas' | 'custo'>('preco');
  const [soDireto, setSoDireto] = useState(false);
  const [cia, setCia] = useState('');
  const [sel, setSel] = useState<Oferta[]>([]);
  const set = (x: Partial<ParametrosPesquisa>) => setP((a) => ({ ...a, ...x }));

  async function pesquisar(par: ParametrosPesquisa) {
    setErro(''); setOcupado(true); setR(null); setSel([]);
    try {
      const limpo: ParametrosPesquisa = { ...par, destinos: par.destinos.filter(Boolean), origens: par.origens.filter(Boolean) };
      if (!limpo.origens.length) throw new Error('Informe a origem.');
      if (!limpo.destinos.length) throw new Error('Informe o destino.');
      if (limpo.modalidade === 'flexivel') { delete limpo.ida; delete limpo.volta; }
      else { delete limpo.periodoInicio; delete limpo.periodoFim; if (limpo.somenteIda) delete limpo.volta; }
      if (limpo.modalidade === 'multiplas_origens' || limpo.modalidade === 'multiplos_destinos') { /* usa as datas informadas */ }
      setR(await repo.pesquisar(limpo));
    } catch (e) { setErro(mensagem(e)); }
    setOcupado(false);
  }

  useEffect(() => {
    const e = receber('pesquisa');
    if (e && e.parametros.modalidade !== 'exploratoria') {
      const par = { ...p, ...e.parametros, destinos: e.parametros.destinos.length ? e.parametros.destinos : [''] };
      if (!par.ida && par.modalidade !== 'flexivel') par.modalidade = 'flexivel';
      setP(par);
      if (e.rodar) pesquisar(par);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cias = useMemo(() => [...new Set((r?.ofertas ?? []).map((o) => o.companhia))].sort(), [r]);
  const lista = useMemo(() => {
    const l = (r?.ofertas ?? []).filter((o) => (!soDireto || o.escalas === 0) && (!cia || o.companhia === cia));
    const f = { preco: (o: Oferta) => o.precoPorPessoa, tempo: (o: Oferta) => o.duracaoMin ?? 9e9, escalas: (o: Oferta) => o.escalas * 1e6 + o.precoPorPessoa, custo: custoBeneficio }[ordem];
    return [...l].sort((a, b) => f(a) - f(b));
  }, [r, ordem, soDireto, cia]);

  const insight = r && Object.values(r.insights ?? {})[0];
  const melhor = lista[0];
  const oportunidade = melhor && insight ? classificar(melhor.precoPorPessoa, [], insight, melhor.adultos) : null;

  function enviar(ev: FormEvent) { ev.preventDefault(); pesquisar(p); }
  const alternarSel = (o: Oferta) => setSel((s) => s.some((x) => x.chave === o.chave) ? s.filter((x) => x.chave !== o.chave) : s.length >= 3 ? [...s.slice(1), o] : [...s, o]);

  return (
    <>
      <style>{CSS_OFERTAS}</style>
      <Cabecalho titulo="Pesquisa de passagens" texto="Com datas exatas, a consulta é em tempo real no Google Flights. Com datas flexíveis, os preços são os vistos nas últimas 48 horas e as duas melhores datas são conferidas em tempo real." />
      <form className="card" onSubmit={enviar} style={{ marginBottom: 16 }}>
        <div className="abas" role="tablist">
          {MODOS.map(([m, n]) => <button key={m} type="button" role="tab" aria-selected={p.modalidade === m} onClick={() => set({ modalidade: m })}>{n}</button>)}
        </div>
        <div className="linha">
          {p.modalidade === 'multiplas_origens' ? (
            <div className="campo"><span>Sair de</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {PROXIMOS.map((c) => { const on = p.origens.includes(c); return <button key={c} type="button" className={'btn peq' + (on ? ' pri' : '')} aria-pressed={on} onClick={() => set({ origens: on ? p.origens.filter((x) => x !== c) : [...p.origens, c] })}>{c}</button>; })}
              </div>
            </div>
          ) : <CampoAeroporto rotulo="Origem" valor={p.origens[0]} aoMudar={(v) => set({ origens: [v] })} />}
          {p.modalidade === 'multiplos_destinos'
            ? [0, 1, 2, 3].map((i) => <CampoAeroporto key={i} rotulo={`Destino ${i + 1}`} valor={p.destinos[i] ?? ''} aoMudar={(v) => { const d = [...p.destinos]; d[i] = v; set({ destinos: d }); }} />)
            : <CampoAeroporto rotulo={p.modalidade === 'open_jaw' ? 'Chegada (ida)' : 'Destino'} valor={p.destinos[0]} aoMudar={(v) => set({ destinos: [v] })} />}
          {p.modalidade === 'open_jaw' && <CampoAeroporto rotulo="Volta sai de" valor={p.origemVolta ?? ''} aoMudar={(v) => set({ origemVolta: v })} />}
        </div>
        {p.modalidade === 'flexivel' ? (
          <div className="linha">
            <label className="campo"><span>Disponível de</span><input type="date" value={p.periodoInicio} min={hoje} onChange={(e) => set({ periodoInicio: e.target.value })} required /></label>
            <label className="campo"><span>Até</span><input type="date" value={p.periodoFim} min={p.periodoInicio} onChange={(e) => set({ periodoFim: e.target.value })} required /></label>
            <label className="campo"><span>Mínimo de dias</span><input type="number" min={1} max={60} value={p.duracaoMin} onChange={(e) => set({ duracaoMin: Number(e.target.value) })} /></label>
            <label className="campo"><span>Máximo de dias</span><input type="number" min={1} max={60} value={p.duracaoMax} onChange={(e) => set({ duracaoMax: Number(e.target.value) })} /></label>
          </div>
        ) : (
          <div className="linha">
            <label className="campo"><span>Ida</span><input type="date" value={p.ida} min={hoje} onChange={(e) => set({ ida: e.target.value })} required /></label>
            {!p.somenteIda && <label className="campo"><span>Volta</span><input type="date" value={p.volta} min={p.ida} onChange={(e) => set({ volta: e.target.value })} required /></label>}
          </div>
        )}
        <div className="linha">
          <label className="campo"><span>Adultos</span><input type="number" min={1} max={9} value={p.adultos} onChange={(e) => set({ adultos: Number(e.target.value) })} /></label>
          <label className="campo"><span>Até quanto por pessoa (opcional)</span><input type="number" min={0} step={50} value={p.orcamentoPorPessoa ?? ''} onChange={(e) => set({ orcamentoPorPessoa: e.target.value ? Number(e.target.value) : undefined })} placeholder="R$" /></label>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, margin: '0 0 14px' }}>
          {p.modalidade !== 'open_jaw' && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!p.somenteIda} onChange={(e) => set({ somenteIda: e.target.checked })} />Só ida</label>}
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={p.maxEscalas === 0} onChange={(e) => set({ maxEscalas: e.target.checked ? 0 : undefined })} />Só voos diretos</label>
        </div>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit" disabled={ocupado}><Icone nome="busca" />{ocupado ? 'Pesquisando…' : 'Pesquisar'}</button>
      </form>

      {r && (
        <section>
          {r.avisos.map((a) => <div key={a} className="aviso"><Icone nome="info" />{a}</div>)}
          <div className="filtros">
            <b style={{ marginRight: 'auto' }}>{lista.length} {lista.length === 1 ? 'opção' : 'opções'}{melhor ? ` · a partir de ${reais(melhor.precoPorPessoa)} por pessoa` : ''}</b>
            <select value={ordem} onChange={(e) => setOrdem(e.target.value as typeof ordem)} aria-label="Ordenar">
              <option value="preco">Menor preço</option><option value="tempo">Menor tempo de viagem</option><option value="escalas">Menos escalas</option><option value="custo">Melhor custo-benefício</option>
            </select>
            <select value={cia} onChange={(e) => setCia(e.target.value)} aria-label="Companhia"><option value="">Todas as companhias</option>{cias.map((c) => <option key={c}>{c}</option>)}</select>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={soDireto} onChange={(e) => setSoDireto(e.target.checked)} />Direto</label>
          </div>
          {insight?.faixaTipica && (
            <div className="aviso info"><Icone nome="grafico" />
              <span>Faixa típica no Google Flights: {reais(insight.faixaTipica[0] / p.adultos)} a {reais(insight.faixaTipica[1] / p.adultos)} por pessoa.{oportunidade && ` O melhor preço desta pesquisa é: ${NOME_OPORTUNIDADE[oportunidade.classe].toLowerCase()}.`}</span>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {sel.length > 0 && <button className="btn pri peq" type="button" onClick={() => ir('comparador', { tipo: 'comparar', ofertas: sel })}><Icone nome="comparar" />Comparar {sel.length} lado a lado</button>}
            <button className="btn peq" type="button" onClick={() => ir('tarefas', { tipo: 'tarefa', tarefa: { nome: 'Monitorar pesquisa', parametros: { ...r.parametros } } })}><Icone nome="relogio" />Monitorar esta pesquisa</button>
            <button className="btn peq" type="button" onClick={async () => avisar(await baixarOuCopiar('pesquisa.csv', ofertasParaCsv(lista), 'text/csv;charset=utf-8'))}><Icone nome="download" />Planilha</button>
          </div>
          {lista.length === 0 ? <section className="card"><Vazio icone="busca">Nenhuma opção com esses filtros.</Vazio></section> : (
            <div className="ofertas">
              {lista.slice(0, 60).map((o) => (
                <OfertaCartao key={o.chave} o={o} selecionada={sel.some((x) => x.chave === o.chave)} aoSelecionar={() => alternarSel(o)}>
                  <button className="btn peq leve" type="button" onClick={async () => { await repo.salvarFavorito({ tipo: 'oferta', titulo: `${o.origem} → ${o.destinoNome} · ${reais(o.precoPorPessoa)}`, dados: { oferta: o }, comprado: false }); avisar('Guardada nos favoritos.'); }}><Icone nome="estrela" tam={16} />Favoritar</button>
                </OfertaCartao>
              ))}
            </div>
          )}
          {lista.length > 60 && <p className="muted">Mostrando as 60 primeiras. Baixe a planilha para ver todas.</p>}
        </section>
      )}
    </>
  );
}
