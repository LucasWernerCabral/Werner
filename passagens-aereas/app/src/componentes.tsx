// Peças das telas de pesquisa: campo de aeroporto, cartão de oferta, selo de preço, gráfico e downloads.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { br } from '../../supabase/functions/_shared/datas.ts';
import { DESTINOS, PAISES, destino, procurarLocal } from '../../supabase/functions/_shared/destinos.ts';
import { duracaoTexto } from '../../supabase/functions/_shared/motor.ts';
import type { Oferta, TipoPreco } from './dados/motor';
import { Icone } from './ui';

export function reais(v: number | null | undefined, centavos = false): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: centavos ? 2 : 0, maximumFractionDigits: centavos ? 2 : 0 });
}

/** Estado (no Brasil) ou país do destino de uma oferta. */
export function lugarDaOferta(o: Oferta): string {
  const d = destino(o.destino);
  return d?.uf ?? d?.paisNome ?? PAISES[o.pais]?.[0] ?? o.pais;
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** "2027-05-12" → "12 mai" */
export function dataCurta(d: string): string {
  return `${Number(d.slice(8, 10))} ${MESES_CURTOS[Number(d.slice(5, 7)) - 1]}`;
}

export function rotuloLocal(iata: string): string {
  const d = destino(iata);
  return d ? `${d.cidade} (${iata})` : iata;
}

const OPCOES = DESTINOS.map((d) => `${d.iata} – ${d.cidade}${d.uf ? ' (' + d.uf + ')' : ', ' + d.paisNome}`);

/** Campo de aeroporto/cidade: aceita código (MCZ), nome (Maceió) ou escolha na lista. */
export function CampoAeroporto({ rotulo, valor, aoMudar, dica }: { rotulo: string; valor: string; aoMudar: (iata: string) => void; dica?: string }) {
  const id = useId();
  const rotuloDe = (v: string) => (v ? OPCOES.find((o) => o.startsWith(v + ' ')) ?? v : '');
  const [texto, setTexto] = useState(rotuloDe(valor));
  const ultimo = useRef(valor);
  // valor trocado de fora (ex.: tela aberta já preenchida): mostra o novo
  useEffect(() => { if (valor !== ultimo.current) { ultimo.current = valor; setTexto(rotuloDe(valor)); } }, [valor]);
  const mudar = (v: string) => { ultimo.current = v; aoMudar(v); };
  const resolver = (t: string) => {
    setTexto(t);
    const cod = /^([A-Za-z]{3})(\s|$)/.exec(t.trim());
    const d = cod && destino(cod[1]) ? destino(cod[1]) : procurarLocal(t);
    if (d) mudar(d.iata);
    else if (cod) mudar(cod[1].toUpperCase());
    else if (!t.trim()) mudar('');
  };
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <input value={texto} onChange={(e) => resolver(e.target.value)} list={id} placeholder="Cidade ou código, ex.: Maceió ou MCZ" autoComplete="off" />
      <datalist id={id}>{OPCOES.map((o) => <option key={o} value={o} />)}</datalist>
      {dica && <small>{dica}</small>}
    </label>
  );
}

export function SeloPreco({ tipo }: { tipo: TipoPreco }) {
  if (tipo === 'tempo_real') return <span className="chip ok" title="Consultado agora no Google Flights">Preço de agora</span>;
  if (tipo === 'sugestao_google') return <span className="chip marca" title="Menor preço que o Google encontrou para esse destino no mês, nas datas que ele sugere; confira antes de comprar">Sugestão do Google</span>;
  if (tipo === 'cache_48h') return <span className="chip atencao" title="Preço que outros viajantes viram nas últimas 48 horas; confirme antes de comprar">Visto nas últimas 48 h</span>;
  return <span className="chip destaque" title="Preço inventado só para mostrar as telas">Simulação</span>;
}

export function OfertaCartao({ o, children, selecionada, aoSelecionar }: { o: Oferta; children?: ReactNode; selecionada?: boolean; aoSelecionar?: () => void }) {
  return (
    <article className={'oferta' + (selecionada ? ' sel' : '')}>
      <div className="of-topo">
        <div style={{ minWidth: 0 }}>
          <b className="of-rota">{destino(o.origem)?.cidade ?? o.origem} → {o.destinoNome}</b>
          <small className="muted">{o.origem} → {o.destino} · {dataCurta(o.ida)}{o.volta ? ` a ${dataCurta(o.volta)} · ${o.dias} dias` : ' · só ida'}</small>
        </div>
        <div className="of-preco">
          <strong className="num">{reais(o.precoPorPessoa)}</strong>
          <small className="muted">por pessoa</small>
          {o.adultos > 1 && <small className="muted">total {reais(o.precoTotal)}</small>}
        </div>
      </div>
      <div className="chips">
        <SeloPreco tipo={o.tipoPreco} />
        <span className="chip">{o.companhia}</span>
        <span className={'chip ' + (o.escalas === 0 ? 'marca' : '')}>{o.escalas === 0 ? 'Voo direto' : `${o.escalas} ${o.escalas === 1 ? 'escala' : 'escalas'}`}</span>
        {o.duracaoMin ? <span className="chip">{duracaoTexto(o.duracaoMin)}</span> : null}
        {o.partida && <span className="chip">Sai {o.partida}{o.chegada ? ` · chega ${o.chegada}` : ''}</span>}
        {o.bagagem && <span className="chip">{o.bagagem}</span>}
        {!o.nacional && <span className="chip">{lugarDaOferta(o)}</span>}
      </div>
      {o.vendedores.length > 1 && (
        <div className="of-vend">{o.vendedores.map((v) => <span key={v.fonte + v.precoPorPessoa}>{v.nome}: <b>{reais(v.precoPorPessoa)}</b></span>)}</div>
      )}
      {o.avisos.length > 0 && <ul className="of-avisos">{o.avisos.map((a) => <li key={a}><Icone nome="alerta" tam={15} />{a}</li>)}</ul>}
      <div className="of-acoes">
        <a className="btn peq pri" href={o.link} target="_blank" rel="noopener"><Icone nome="externo" tam={16} />Ver e comprar</a>
        {aoSelecionar && <button className={'btn peq' + (selecionada ? ' pri' : '')} type="button" aria-pressed={!!selecionada} onClick={aoSelecionar}>{selecionada ? 'Selecionada' : 'Comparar'}</button>}
        {children}
      </div>
    </article>
  );
}

export const CSS_OFERTAS = `
.ofertas{display:grid;gap:10px}
.oferta{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;box-shadow:var(--sh)}
.oferta.sel{border-color:var(--brand);box-shadow:0 0 0 2px color-mix(in srgb,var(--brand) 30%,transparent)}
.of-topo{display:flex;gap:12px;align-items:flex-start;justify-content:space-between}
.of-rota{display:block;font-weight:600}
.of-preco{text-align:right;flex:none}
.of-preco strong{display:block;font:700 22px/1.1 var(--hf);color:var(--ink)}
.of-preco small,.of-topo small{display:block;font-size:13px}
.oferta .chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0}
.of-vend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13.5px;color:var(--ink2);margin-top:8px}
.of-avisos{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:4px;font-size:13.5px;color:var(--warn)}
.of-avisos li{display:flex;gap:6px;align-items:flex-start}
.of-acoes{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
`;

/** Gráfico de linha simples (SVG na largura real do espaço, para o texto não ficar minúsculo no celular). */
export function GraficoLinha({ pontos, altura = 200 }: { pontos: { rotulo: string; valor: number }[]; altura?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => setW(Math.max(260, Math.round(el.getBoundingClientRect().width)));
    medir();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  if (pontos.length < 2) return <div ref={ref}><p className="muted" style={{ fontSize: 14 }}>São precisos pelo menos 2 registros para o gráfico.</p></div>;
  const H = altura, m = { e: 70, d: 10, t: 12, b: 26 };
  const vs = pontos.map((p) => p.valor);
  const min = Math.min(...vs), max = Math.max(...vs), faixa = max - min || 1;
  const x = (i: number) => m.e + (i / (pontos.length - 1)) * (W - m.e - m.d);
  const y = (v: number) => m.t + (1 - (v - min) / faixa) * (H - m.t - m.b);
  const d = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(' ');
  const ticks = [min, min + faixa / 2, max];
  const passo = Math.max(1, Math.ceil(pontos.length / Math.max(2, Math.floor(W / 70))));
  return (
    <div ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Evolução do preço" style={{ display: 'block' }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={m.e} x2={W - m.d} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={m.e - 6} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--muted)">{reais(t)}</text>
          </g>
        ))}
        <path d={`${d} L${x(pontos.length - 1)},${H - m.b} L${m.e},${H - m.b} Z`} fill="color-mix(in srgb, var(--brand) 12%, transparent)" />
        <path d={d} fill="none" stroke="var(--brand)" strokeWidth="2.5" strokeLinejoin="round" />
        {pontos.map((p, i) => (i === pontos.length - 1 || (i % passo === 0 && pontos.length - 1 - i >= passo * 0.7)) && (
          <text key={i} x={x(i)} y={H - 7} textAnchor={i === pontos.length - 1 ? 'end' : 'middle'} fontSize="12" fill="var(--muted)">{p.rotulo}</text>
        ))}
        <circle cx={x(pontos.length - 1)} cy={y(vs[vs.length - 1])} r="4.5" fill="var(--brand)" />
      </svg>
    </div>
  );
}

type Downloads = { save(r: { filename: string; data: string }): Promise<unknown> };

/** Baixa um arquivo. Dentro do Claude usa o salvamento do próprio Claude; onde não houver, copia o conteúdo. */
export async function baixarOuCopiar(nome: string, conteudo: string, tipo: string): Promise<string> {
  const w = window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } };
  if (typeof w.claude?.use === 'function') {
    const d = (await Promise.race([w.claude.use('downloads').catch(() => null), new Promise((r) => setTimeout(() => r(null), 4000))])) as Downloads | null;
    if (d) {
      try { await d.save({ filename: nome, data: conteudo }); return `Arquivo ${nome} salvo.`; }
      catch (e) { if ((e as { code?: string })?.code === 'declined') return 'Download cancelado.'; }
    }
    try { await navigator.clipboard.writeText(conteudo); return 'Aqui não dá para baixar: o conteúdo foi copiado.'; } catch { return 'Não foi possível baixar nem copiar aqui.'; }
  }
  try {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = document.createElement('a');
    a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return `Arquivo ${nome} baixado.`;
  } catch {
    try { await navigator.clipboard.writeText(conteudo); return 'O download não é permitido aqui: o conteúdo foi copiado.'; } catch { return 'Não foi possível baixar nem copiar aqui.'; }
  }
}

export function csv(linhas: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + linhas.map((l) => l.map(esc).join(';')).join('\n');
}

export function ofertasParaCsv(of: Oferta[]): string {
  return csv([
    ['Origem', 'Destino', 'Cidade', 'País', 'Ida', 'Volta', 'Dias', 'Adultos', 'Preço por pessoa (R$)', 'Total (R$)', 'Companhia', 'Escalas', 'Duração', 'Tipo de preço', 'Fonte', 'Link'],
    ...of.map((o) => [o.origem, o.destino, o.destinoNome, lugarDaOferta(o), br(o.ida), o.volta ? br(o.volta) : '', o.dias ?? '', o.adultos,
      o.precoPorPessoa, o.precoTotal, o.companhia, o.escalas, duracaoTexto(o.duracaoMin), o.tipoPreco === 'tempo_real' ? 'agora' : o.tipoPreco === 'sugestao_google' ? 'sugestão do Google' : o.tipoPreco === 'cache_48h' ? 'últimas 48 h' : 'simulação', o.vendedores[0]?.nome ?? '', o.link]),
  ]);
}
