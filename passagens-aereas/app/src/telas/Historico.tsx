import { useEffect, useState } from 'react';
import { classificar, estatisticas, NOME_OPORTUNIDADE, serie, tendencia } from '../../../supabase/functions/_shared/analise.ts';
import { br, brCurta } from '../../../supabase/functions/_shared/datas.ts';
import { nomeFonte } from '../../../supabase/functions/_shared/provedores.ts';
import { GraficoLinha, reais, rotuloLocal } from '../componentes';
import { useApp } from '../contexto';
import type { PontoHistorico } from '../dados/motor';
import { Cabecalho, Icone, Vazio, dataHora, useCarregar } from '../ui';

export function descreverChave(chave: string): string {
  const p = chave.split('-');
  if (p[2] === 'periodo') return `período flexível · ${p[3]} ${p[3] === '1' ? 'adulto' : 'adultos'}`;
  const ida = p.slice(2, 5).join('-'), volta = p[5] === 'so' ? '' : p.slice(5, 8).join('-');
  const ad = p[p.length - 1];
  return `${br(ida)}${volta ? ' a ' + br(volta) : ' (só ida)'} · ${ad} ${ad === '1' ? 'adulto' : 'adultos'}`;
}

export function Historico() {
  const { repo, versao, receber } = useApp();
  const rotas = useCarregar(() => repo.rotasMonitoradas(), [repo, versao]);
  const [chave, setChave] = useState('');
  const [filtro, setFiltro] = useState('');
  const pedido = receber('historico')?.chaveRota ?? '';

  useEffect(() => {
    if (!rotas.dados?.length || chave) return;
    const r = rotas.dados.find((x) => x.chaveRota === pedido) ?? rotas.dados.find((x) => pedido && x.chaveRota.startsWith(pedido)) ?? rotas.dados[0];
    setChave(r.chaveRota);
  }, [rotas.dados, pedido, chave]);

  const pontos = useCarregar(() => (chave ? repo.historico(chave) : Promise.resolve([] as PontoHistorico[])), [repo, chave, versao]);
  const lista = (rotas.dados ?? []).filter((r) => !filtro || (r.origem + r.destino + rotuloLocal(r.destino)).toLowerCase().includes(filtro.toLowerCase()));
  const rota = rotas.dados?.find((r) => r.chaveRota === chave);

  return (
    <>
      <style>{`.dupla.hist{grid-template-columns:minmax(0,1fr) minmax(0,1.6fr)}.lista-rotas{max-height:520px;overflow:auto}@media (max-width:899px){.dupla.hist{grid-template-columns:minmax(0,1fr)}.lista-rotas{max-height:280px}}`}</style>
      <Cabecalho titulo="Histórico de preços" texto="Cada execução das tarefas guarda o menor preço de cada rota. Só são comparadas viagens equivalentes: mesma rota, mesmas datas (ou o mesmo período) e mesmo número de passageiros." />
      {!rotas.dados ? <p className="muted">Carregando…</p> : !rotas.dados.length ? (
        <section className="card"><Vazio icone="grafico">Ainda não há histórico. Ele começa a ser formado quando as tarefas rodam.</Vazio></section>
      ) : (
        <div className="dupla hist">
          <section className="card">
            <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar rota" aria-label="Filtrar rota" style={{ width: '100%', minHeight: 42, borderRadius: 10, border: '1px solid var(--line)', padding: '0 12px', marginBottom: 6 }} />
            <div className="lista lista-rotas">
              {lista.map((r) => (
                <button key={r.chaveRota} type="button" className="item" aria-pressed={r.chaveRota === chave} onClick={() => setChave(r.chaveRota)}
                  style={{ width: '100%', textAlign: 'left', border: 0, borderTop: '1px solid var(--line)', cursor: 'pointer', borderRadius: 10, padding: '10px 8px', background: r.chaveRota === chave ? 'var(--tint)' : 'none' }}>
                  <span className="txt"><b>{r.origem} → {rotuloLocal(r.destino)}</b><small>{descreverChave(r.chaveRota)} · {r.pontos} registros</small></span>
                  <b className="num">{reais(r.ultimo)}</b>
                </button>
              ))}
            </div>
          </section>
          {rota && pontos.dados ? <Detalhe pontos={pontos.dados} titulo={`${rotuloLocal(rota.origem)} → ${rotuloLocal(rota.destino)}`} sub={descreverChave(rota.chaveRota)} /> : <section className="card"><p className="muted">Carregando…</p></section>}
        </div>
      )}
    </>
  );
}

function Detalhe({ pontos, titulo, sub }: { pontos: PontoHistorico[]; titulo: string; sub: string }) {
  const s = serie(pontos);
  const est = estatisticas(pontos);
  const tend = tendencia(pontos);
  const ult = s[s.length - 1];
  const cls = ult ? classificar(ult.precoPorPessoa, s.slice(0, -1)) : null;
  const porCia = agrupar(pontos, (p) => p.companhia);
  const porFonte = agrupar(pontos, (p) => nomeFonte(p.fonte));
  const var_ = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${reais(Math.abs(v))}`);
  return (
    <section className="card">
      <h3 style={{ marginTop: 0, marginBottom: 2 }}>{titulo}</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>{sub}</p>
      {cls && (
        <div className={'aviso ' + (cls.classe === 'excelente' || cls.classe === 'boa' ? 'info' : '')} style={{ marginBottom: 12 }}>
          <Icone nome={cls.classe === 'excelente' || cls.classe === 'boa' ? 'ok' : 'info'} />
          <span><b>{NOME_OPORTUNIDADE[cls.classe]}</b> · {cls.criterio}</span>
        </div>
      )}
      <GraficoLinha pontos={s.map((p) => ({ rotulo: brCurta(p.registradoEm.slice(0, 10)), valor: p.precoPorPessoa }))} />
      <div className="kpis" style={{ marginTop: 12 }}>
        <Mini rot="Último" v={reais(est.ultimo)} />
        <Mini rot="Menor" v={reais(est.menor)} />
        <Mini rot="Maior" v={reais(est.maior)} />
        <Mini rot="Média" v={reais(est.media)} />
        <Mini rot="No dia" v={var_(est.variacaoDia)} />
        <Mini rot="Na semana" v={var_(est.variacaoSemana)} />
        <Mini rot="No mês" v={var_(est.variacaoMes)} />
        <Mini rot="Queda desde o maior" v={est.reducaoPct === null ? '—' : est.reducaoPct.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'} />
      </div>
      <p style={{ fontSize: 14.5 }}>
        Tendência: <b>{tend.tendencia === 'caindo' ? 'caindo' : tend.tendencia === 'subindo' ? 'subindo' : tend.tendencia === 'estavel' ? 'estável' : 'dados insuficientes'}</b>
        {tend.tendencia !== 'sem_dados' && ` (cerca de ${reais(Math.abs(tend.porDia))} por dia)`}. É uma estimativa com base nos registros, sem garantia de como o preço vai se comportar.
      </p>
      <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))' }}>
        <Tabela titulo="Por companhia" linhas={porCia} />
        <Tabela titulo="Por fonte" linhas={porFonte} />
      </div>
      <details style={{ marginTop: 12 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Todos os registros ({pontos.length})</summary>
        <div className="rolar"><table className="tabela"><thead><tr><th>Quando</th><th>Viagem</th><th>Companhia</th><th className="num">Por pessoa</th></tr></thead>
          <tbody>{[...pontos].reverse().map((p, i) => <tr key={i}><td>{dataHora(p.registradoEm)}</td><td>{br(p.ida)}{p.volta ? ' a ' + br(p.volta) : ''}</td><td>{p.companhia}</td><td className="num">{reais(p.precoPorPessoa)}</td></tr>)}</tbody></table></div>
      </details>
    </section>
  );
}

function Mini({ rot, v }: { rot: string; v: string }) {
  return <div className="kpi" style={{ padding: 12 }}><div className="rot">{rot}</div><strong className="num" style={{ fontSize: 19 }}>{v}</strong></div>;
}

function agrupar(pontos: PontoHistorico[], k: (p: PontoHistorico) => string) {
  const m = new Map<string, number[]>();
  for (const p of pontos) m.set(k(p), [...(m.get(k(p)) ?? []), p.precoPorPessoa]);
  return [...m.entries()].map(([n, v]) => ({ n, menor: Math.min(...v), media: v.reduce((a, b) => a + b, 0) / v.length, qtd: v.length })).sort((a, b) => a.menor - b.menor);
}

function Tabela({ titulo, linhas }: { titulo: string; linhas: ReturnType<typeof agrupar> }) {
  return (
    <div>
      <b style={{ fontSize: 14 }}>{titulo}</b>
      <table className="tabela"><thead><tr><th></th><th className="num">Menor</th><th className="num">Média</th></tr></thead>
        <tbody>{linhas.map((l) => <tr key={l.n}><td>{l.n} <small className="muted">({l.qtd})</small></td><td className="num">{reais(l.menor)}</td><td className="num">{reais(l.media)}</td></tr>)}</tbody></table>
    </div>
  );
}
