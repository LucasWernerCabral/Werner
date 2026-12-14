import { useEffect, useMemo, useState } from 'react';
import { br } from '../../../supabase/functions/_shared/datas.ts';
import { CONTINENTES, destino } from '../../../supabase/functions/_shared/destinos.ts';
import { CSS_OFERTAS, OfertaCartao, lugarDaOferta, reais } from '../componentes';
import { useApp } from '../contexto';
import type { Oferta, ResultadoPesquisa } from '../dados/motor';
import { BRASIL, MAPA_A, MAPA_L, TERRA, VIZINHOS } from '../mapa-contornos';
import { Cabecalho, Icone, Vazio, dataHora } from '../ui';

const xy = (lat: number, lon: number): [number, number] => [((lon + 180) / 360) * MAPA_L, ((90 - lat) / 180) * MAPA_A];
/** Posição do destino: a da lista própria ou a que a fonte informou. */
function posicao(o: Oferta): [number, number] | null {
  const d = destino(o.destino);
  return d ? [d.lat, d.lon] : o.coords ?? null;
}
const VISTAS = { mundo: [0, 20, 1000, 390], brasil: [289, 228, 126, 120] } as const;

export function Mapa() {
  const { repo, ir } = useApp();
  const [r, setR] = useState<ResultadoPesquisa | null>(null);
  const [carregado, setCarregado] = useState(false);
  const [vista, setVista] = useState<'mundo' | 'brasil'>('mundo');
  const [teto, setTeto] = useState(0);
  const [cont, setCont] = useState('');
  const [soDireto, setSoDireto] = useState(false);
  const [sel, setSel] = useState<Oferta | null>(null);

  useEffect(() => {
    (async () => {
      const lista = await repo.pesquisasRecentes(15);
      const ult = lista.find((x) => x.parametros.modalidade === 'exploratoria') ?? lista[0];
      if (ult) setR(await repo.resultadoDaPesquisa(ult.id));
      setCarregado(true);
    })();
  }, [repo]);

  const todas = useMemo(() => {
    const m = new Map<string, Oferta>();
    for (const o of r?.ofertas ?? []) { const a = m.get(o.destino); if (!a || o.precoPorPessoa < a.precoPorPessoa) m.set(o.destino, o); }
    return [...m.values()].filter((o) => posicao(o)).sort((a, b) => b.precoPorPessoa - a.precoPorPessoa);
  }, [r]);
  const maxPreco = Math.max(0, ...todas.map((o) => o.precoPorPessoa));
  useEffect(() => { setTeto(Math.ceil(maxPreco / 100) * 100); }, [maxPreco]);
  const visiveis = todas.filter((o) => o.precoPorPessoa <= (teto || Infinity) && (!cont || (cont === 'Brasil' ? o.nacional : o.continente === cont)) && (!soDireto || o.escalas === 0));
  const precos = visiveis.map((o) => o.precoPorPessoa).sort((a, b) => a - b);
  const q1 = precos[Math.floor(precos.length / 3)] ?? 0, q2 = precos[Math.floor((precos.length * 2) / 3)] ?? 0;
  const cor = (v: number) => (v <= q1 ? 'var(--ok)' : v <= q2 ? 'var(--warn)' : 'var(--accent)');
  const vb = VISTAS[vista];
  const raio = vb[2] / 150;
  const origem = r ? destino(r.parametros.origens[0]) : undefined;

  if (!carregado) return <p className="muted">Carregando…</p>;
  return (
    <>
      <style>{CSS_OFERTAS + MAPA_CSS}</style>
      <Cabecalho titulo="Mapa de oportunidades" texto="Os destinos da última exploração, com o menor preço por pessoa. Toque num ponto para ver a oferta." />
      {!r || !todas.length ? (
        <section className="card"><Vazio icone="mapa">Faça uma exploração de destinos para preencher o mapa.<br /><button className="btn pri" type="button" style={{ marginTop: 12 }} onClick={() => ir('explorador')}><Icone nome="globo" />Explorar destinos</button></Vazio></section>
      ) : (
        <>
          <p className="muted" style={{ fontSize: 14, marginTop: 0 }}>Saindo de {r.parametros.origens.join(', ')} · {r.parametros.periodoInicio ? `${br(r.parametros.periodoInicio)} a ${br(r.parametros.periodoFim ?? '')}` : br(r.parametros.ida ?? '')} · pesquisa de {dataHora(r.geradoEm)}</p>
          <div className="filtros">
            <div className="abas" role="tablist" style={{ margin: 0 }}>
              <button type="button" role="tab" aria-selected={vista === 'mundo'} onClick={() => setVista('mundo')}>Mundo</button>
              <button type="button" role="tab" aria-selected={vista === 'brasil'} onClick={() => setVista('brasil')}>Brasil</button>
            </div>
            <select value={cont} onChange={(e) => setCont(e.target.value)} aria-label="Região"><option value="">Todas as regiões</option><option>Brasil</option>{CONTINENTES.map((c) => <option key={c}>{c}</option>)}</select>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={soDireto} onChange={(e) => setSoDireto(e.target.checked)} />Só diretos</label>
          </div>
          <label className="campo" style={{ maxWidth: 420 }}><span>Até {reais(teto)} por pessoa · {visiveis.length} destinos</span>
            <input type="range" min={0} max={Math.ceil(maxPreco / 100) * 100} step={50} value={teto} onChange={(e) => setTeto(Number(e.target.value))} style={{ minHeight: 30, padding: 0 }} />
          </label>
          <section className="card mapa-card">
            <svg viewBox={vb.join(' ')} width="100%" role="img" aria-label={`Mapa com ${visiveis.length} destinos`} className="mapa">
              <path d={TERRA} className="terra" />
              {vista === 'brasil' && <path d={VIZINHOS} className="viz" strokeWidth={vb[2] / 900} />}
              <path d={BRASIL} className="br" strokeWidth={vb[2] / 700} />
              {origem && (() => { const [x, y] = xy(origem.lat, origem.lon); return <g><circle cx={x} cy={y} r={raio * 1.5} className="origem" /><text x={x + raio * 2} y={y + raio * 0.6} fontSize={raio * 3.2} className="rot">{origem.cidade}</text></g>; })()}
              {visiveis.map((o) => {
                const [x, y] = xy(...posicao(o)!);
                return (
                  <g key={o.destino} className="ponto" role="button" tabIndex={0} aria-label={`${o.destinoNome}: ${reais(o.precoPorPessoa)}`}
                    onClick={() => setSel(o)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(o); } }}>
                    <circle cx={x} cy={y} r={raio * (sel?.destino === o.destino ? 1.8 : 1.2)} fill={cor(o.precoPorPessoa)} stroke="var(--card)" strokeWidth={raio * 0.35} />
                    <title>{o.destinoNome} · {reais(o.precoPorPessoa)}</title>
                  </g>
                );
              })}
            </svg>
            <div className="legenda">
              <span><i style={{ background: 'var(--ok)' }} />até {reais(q1)}</span>
              <span><i style={{ background: 'var(--warn)' }} />até {reais(q2)}</span>
              <span><i style={{ background: 'var(--accent)' }} />acima</span>
              <span><i className="o" />origem</span>
            </div>
          </section>
          {sel && (
            <section style={{ marginTop: 14 }}>
              <OfertaCartao o={sel}>
                <button className="btn peq" type="button" onClick={() => ir('calendario', { tipo: 'pesquisa', rodar: true, parametros: { modalidade: 'flexivel', origens: [sel.origem], destinos: [sel.destino], adultos: sel.adultos, periodoInicio: r.parametros.periodoInicio, periodoFim: r.parametros.periodoFim, duracaoMin: r.parametros.duracaoMin, duracaoMax: r.parametros.duracaoMax } })}><Icone nome="calendario" tam={16} />Calendário</button>
                <button className="btn peq" type="button" onClick={() => ir('pesquisa', { tipo: 'pesquisa', rodar: true, parametros: { modalidade: 'tradicional', origens: [sel.origem], destinos: [sel.destino], ida: sel.ida, volta: sel.volta, adultos: sel.adultos } })}><Icone nome="busca" tam={16} />Conferir agora</button>
                <button className="btn peq leve" type="button" onClick={() => setSel(null)}>Fechar</button>
              </OfertaCartao>
            </section>
          )}
          <section className="card" style={{ marginTop: 14 }}>
            <h3 style={{ marginTop: 0 }}>Os 10 mais baratos no mapa</h3>
            <div className="lista">
              {[...visiveis].reverse().slice(0, 10).map((o, i) => (
                <button key={o.destino} type="button" className="item" style={{ background: 'none', border: 0, borderTop: i ? '1px solid var(--line)' : 0, width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => setSel(o)}>
                  <span className="txt"><b>{i + 1}. {o.destinoNome}</b><small>{lugarDaOferta(o)} · {br(o.ida)}{o.volta ? ` a ${br(o.volta)}` : ''}</small></span>
                  <b className="num">{reais(o.precoPorPessoa)}</b>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}

/** Mapa com um ponto por destino (o mais barato de cada um). Usado na tela Mapa e na aba Buscar. */
export function MapaDestinos({ ofertas, origem, selecionado, aoEscolher }: { ofertas: Oferta[]; origem?: string; selecionado?: string; aoEscolher: (o: Oferta) => void }) {
  const [vista, setVista] = useState<'mundo' | 'brasil'>(() => (ofertas.length && ofertas.every((o) => o.nacional) ? 'brasil' : 'mundo'));
  const pontos = useMemo(() => {
    const m = new Map<string, Oferta>();
    for (const o of ofertas) { const a = m.get(o.destino); if (!a || o.precoPorPessoa < a.precoPorPessoa) m.set(o.destino, o); }
    return [...m.values()].filter((o) => posicao(o)).sort((a, b) => b.precoPorPessoa - a.precoPorPessoa);
  }, [ofertas]);
  const precos = pontos.map((o) => o.precoPorPessoa).sort((a, b) => a - b);
  const q1 = precos[Math.floor(precos.length / 3)] ?? 0, q2 = precos[Math.floor((precos.length * 2) / 3)] ?? 0;
  const cor = (v: number) => (v <= q1 ? 'var(--ok)' : v <= q2 ? 'var(--warn)' : 'var(--accent)');
  const vb = VISTAS[vista];
  const raio = vb[2] / 150;
  const og = origem ? destino(origem) : undefined;
  return (
    <section className="card mapa-card">
      <style>{MAPA_CSS}</style>
      <div className="abas" role="tablist" style={{ marginBottom: 8 }}>
        <button type="button" role="tab" aria-selected={vista === 'mundo'} onClick={() => setVista('mundo')}>Mundo</button>
        <button type="button" role="tab" aria-selected={vista === 'brasil'} onClick={() => setVista('brasil')}>Brasil</button>
      </div>
      <svg viewBox={vb.join(' ')} width="100%" role="img" aria-label={`Mapa com ${pontos.length} destinos`} className="mapa">
        <path d={TERRA} className="terra" />
        {vista === 'brasil' && <path d={VIZINHOS} className="viz" strokeWidth={vb[2] / 900} />}
        <path d={BRASIL} className="br" strokeWidth={vb[2] / 700} />
        {og && (() => { const [x, y] = xy(og.lat, og.lon); return <g><circle cx={x} cy={y} r={raio * 1.5} className="origem" /><text x={x + raio * 2} y={y + raio * 0.6} fontSize={raio * 3.2} className="rot">{og.cidade}</text></g>; })()}
        {pontos.map((o) => {
          const [x, y] = xy(...posicao(o)!);
          return (
            <g key={o.destino} className="ponto" role="button" tabIndex={0} aria-label={`${o.destinoNome}: ${reais(o.precoPorPessoa)}`}
              onClick={() => aoEscolher(o)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aoEscolher(o); } }}>
              <circle cx={x} cy={y} r={raio * (selecionado === o.destino ? 1.8 : 1.2)} fill={cor(o.precoPorPessoa)} stroke="var(--card)" strokeWidth={raio * 0.35} />
              <title>{o.destinoNome} · {reais(o.precoPorPessoa)}</title>
            </g>
          );
        })}
      </svg>
      <div className="legenda">
        <span><i style={{ background: 'var(--ok)' }} />até {reais(q1)}</span>
        <span><i style={{ background: 'var(--warn)' }} />até {reais(q2)}</span>
        <span><i style={{ background: 'var(--accent)' }} />acima</span>
        {og && <span><i className="o" />saída</span>}
      </div>
    </section>
  );
}

const MAPA_CSS = `
.mapa-card{padding:10px;overflow:hidden}
.mapa{display:block;background:color-mix(in srgb,var(--brand) 7%,var(--card));border-radius:12px}
.mapa .terra{fill:color-mix(in srgb,var(--ink) 10%,var(--card));stroke:none}
.mapa .viz{fill:none;stroke:color-mix(in srgb,var(--ink) 25%,transparent)}
.mapa .br{fill:color-mix(in srgb,var(--brand) 18%,var(--card));stroke:color-mix(in srgb,var(--brand) 60%,transparent)}
.mapa .origem{fill:var(--deep);stroke:var(--card)}
.mapa .rot{fill:var(--ink);font-weight:600;paint-order:stroke;stroke:var(--card);stroke-width:.6px}
.mapa .ponto{cursor:pointer;outline:none}
.mapa .ponto:focus-visible circle{stroke:var(--ink)}
.legenda{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;color:var(--muted);padding:10px 6px 2px}
.legenda span{display:flex;align-items:center;gap:6px}
.legenda i{width:11px;height:11px;border-radius:50%;display:inline-block}
.legenda i.o{background:var(--deep)}
`;
