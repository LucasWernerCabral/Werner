import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { br, brCurta, diaDaSemana, DIA_SEMANA_CURTO, feriadosNoPeriodo, hojeMaceio, mesesDoPeriodo, NOME_MES, somarDias, ultimoDiaDoMes } from '../../../supabase/functions/_shared/datas.ts';
import { melhorPorDia } from '../../../supabase/functions/_shared/motor.ts';
import { CampoAeroporto, CSS_OFERTAS, OfertaCartao, reais, rotuloLocal } from '../componentes';
import { useApp } from '../contexto';
import type { Oferta, ParametrosPesquisa, ResultadoPesquisa } from '../dados/motor';
import { Cabecalho, Icone, Vazio, mensagem } from '../ui';

export function Calendario() {
  const { repo, prefs, ir, receber } = useApp();
  const hoje = hojeMaceio();
  const mes = somarDias(hoje, 25).slice(0, 7);
  const [p, setP] = useState<ParametrosPesquisa>({
    modalidade: 'flexivel', origens: [prefs.origem_padrao], destinos: [''], adultos: prefs.adultos_padrao,
    periodoInicio: mes + '-01' < hoje ? somarDias(hoje, 1) : mes + '-01', periodoFim: ultimoDiaDoMes(mes), duracaoMin: 7, duracaoMax: 7,
  });
  const [r, setR] = useState<ResultadoPesquisa | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [dia, setDia] = useState<string | null>(null);
  const set = (x: Partial<ParametrosPesquisa>) => setP((a) => ({ ...a, ...x }));

  async function rodar(par: ParametrosPesquisa) {
    setErro(''); setOcupado(true); setDia(null);
    try {
      if (!par.destinos[0]) throw new Error('Informe o destino.');
      setR(await repo.pesquisar({ ...par, modalidade: 'flexivel', destinos: par.destinos.filter(Boolean), conferir: false }));
    } catch (e) { setErro(mensagem(e)); }
    setOcupado(false);
  }

  useEffect(() => {
    const e = receber('pesquisa');
    if (e) { const par = { ...p, ...e.parametros, modalidade: 'flexivel' as const, destinos: e.parametros.destinos.length ? e.parametros.destinos : [''] }; setP(par); if (e.rodar && par.destinos[0]) rodar(par); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const porDia = useMemo(() => melhorPorDia(r?.ofertas ?? []), [r]);
  const valores = [...porDia.values()].map((o) => o.precoPorPessoa).sort((a, b) => a - b);
  const q1 = valores[Math.floor(valores.length / 3)] ?? 0, q2 = valores[Math.floor((valores.length * 2) / 3)] ?? 0;
  const nivel = (v: number) => (v <= q1 ? 'barato' : v <= q2 ? 'medio' : 'caro');
  const melhores = useMemo(() => [...(r?.ofertas ?? [])].sort((a, b) => a.precoPorPessoa - b.precoPorPessoa).slice(0, 5), [r]);
  const ini = r?.parametros.periodoInicio ?? p.periodoInicio!, fim = r?.parametros.periodoFim ?? p.periodoFim!;
  const meses = r ? mesesDoPeriodo(ini, fim) : [];
  const feriados = r ? feriadosNoPeriodo(ini, fim) : [];
  const porMes = meses.map((m) => ({ m, o: [...porDia.values()].filter((o) => o.ida.startsWith(m)).sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0] }));
  const doDia = dia ? (r?.ofertas ?? []).filter((o) => o.ida === dia).sort((a, b) => a.precoPorPessoa - b.precoPorPessoa) : [];

  function enviar(ev: FormEvent) { ev.preventDefault(); rodar(p); }

  return (
    <>
      <style>{CSS_OFERTAS + CAL_CSS}</style>
      <Cabecalho titulo="Calendário de preços" texto="Escolha a rota, o período em que pode viajar e quantos dias quer ficar. O calendário mostra o menor preço para cada dia de ida." />
      <form className="card" onSubmit={enviar} style={{ marginBottom: 16 }}>
        <div className="linha">
          <CampoAeroporto rotulo="Origem" valor={p.origens[0]} aoMudar={(v) => set({ origens: [v] })} />
          <CampoAeroporto rotulo="Destino" valor={p.destinos[0]} aoMudar={(v) => set({ destinos: [v] })} />
        </div>
        <div className="linha">
          <label className="campo"><span>Disponível de</span><input type="date" value={p.periodoInicio} min={hoje} onChange={(e) => set({ periodoInicio: e.target.value })} required /></label>
          <label className="campo"><span>Até</span><input type="date" value={p.periodoFim} min={p.periodoInicio} onChange={(e) => set({ periodoFim: e.target.value })} required /></label>
          <label className="campo"><span>Mínimo de dias</span><input type="number" min={1} max={60} value={p.duracaoMin} onChange={(e) => set({ duracaoMin: Number(e.target.value) })} /></label>
          <label className="campo"><span>Máximo de dias</span><input type="number" min={1} max={60} value={p.duracaoMax} onChange={(e) => set({ duracaoMax: Number(e.target.value) })} /></label>
          <label className="campo"><span>Adultos</span><input type="number" min={1} max={9} value={p.adultos} onChange={(e) => set({ adultos: Number(e.target.value) })} /></label>
        </div>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit" disabled={ocupado}><Icone nome="calendario" />{ocupado ? 'Montando…' : 'Montar calendário'}</button>
      </form>

      {r && (porDia.size === 0 ? <section className="card"><Vazio icone="calendario">Nenhum preço encontrado nesse período.</Vazio></section> : (
        <>
          {r.avisos.map((a) => <div key={a} className="aviso"><Icone nome="info" />{a}</div>)}
          <h3 style={{ margin: '4px 0 8px' }}>{rotuloLocal(r.parametros.origens[0])} → {rotuloLocal(r.parametros.destinos[0])}</h3>
          <div className="legenda-cal"><span><i className="barato" />mais baratos</span><span><i className="medio" />médios</span><span><i className="caro" />mais caros</span><span><i className="feriado" />feriado</span></div>
          <div className="grade" style={{ marginBottom: 14 }}>
            {meses.map((m) => <Mes key={m} mes={m} porDia={porDia} nivel={nivel} feriados={feriados.map((f) => f.data)} sel={dia} aoEscolher={setDia} />)}
          </div>
          {dia && (
            <section className="card" style={{ marginBottom: 14 }}>
              <h3 style={{ marginTop: 0 }}>Saindo em {br(dia)}</h3>
              <div className="ofertas">{doDia.slice(0, 6).map((o) => <OfertaCartao key={o.chave} o={o}><Conferir o={o} /></OfertaCartao>)}</div>
              <Vizinhos dia={dia} porDia={porDia} />
            </section>
          )}
          <div className="dupla">
            <section className="card">
              <h3 style={{ marginTop: 0 }}>As 5 combinações mais baratas</h3>
              <div className="lista">
                {melhores.map((o) => (
                  <div className="item" key={o.chave}>
                    <div className="txt"><b>{br(o.ida)}{o.volta ? ` → ${br(o.volta)}` : ''}</b><small>{DIA_SEMANA_CURTO[diaDaSemana(o.ida)]}{o.volta ? ` a ${DIA_SEMANA_CURTO[diaDaSemana(o.volta)]} · ${o.dias} dias` : ''} · {o.companhia}</small></div>
                    <b className="num">{reais(o.precoPorPessoa)}</b>
                  </div>
                ))}
              </div>
            </section>
            <section className="card">
              <h3 style={{ marginTop: 0 }}>Comparação entre meses</h3>
              <div className="lista">
                {porMes.map(({ m, o }) => (
                  <div className="item" key={m}>
                    <div className="txt"><b>{mesAno(m)}</b><small>{o ? `melhor ida em ${br(o.ida)}` : 'sem preço'}</small></div>
                    <b className="num">{o ? reais(o.precoPorPessoa) : '—'}</b>
                  </div>
                ))}
              </div>
              {feriados.length > 0 && <>
                <h3>Feriados no período</h3>
                <div className="lista">
                  {feriados.map((f) => { const perto = [...porDia.values()].filter((o) => Math.abs(new Date(o.ida).getTime() - new Date(f.data).getTime()) <= 3 * 864e5).sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0]; return (
                    <div className="item" key={f.data}><div className="txt"><b>{f.nome}</b><small>{br(f.data)} ({DIA_SEMANA_CURTO[diaDaSemana(f.data)]}){f.prolongado ? ' · feriado prolongado' : ''}</small></div><span className="num">{perto ? `a partir de ${reais(perto.precoPorPessoa)}` : ''}</span></div>
                  ); })}
                </div>
              </>}
            </section>
          </div>
        </>
      ))}
    </>
  );

  function Conferir({ o }: { o: Oferta }) {
    return <button className="btn peq" type="button" onClick={() => ir('pesquisa', { tipo: 'pesquisa', rodar: true, parametros: { modalidade: 'tradicional', origens: [o.origem], destinos: [o.destino], ida: o.ida, volta: o.volta, adultos: o.adultos } })}><Icone nome="busca" tam={16} />Conferir agora</button>;
  }
}

function mesAno(m: string): string {
  const n = NOME_MES[Number(m.slice(5)) - 1];
  return n[0].toUpperCase() + n.slice(1) + ' de ' + m.slice(0, 4);
}

function Mes({ mes, porDia, nivel, feriados, sel, aoEscolher }: { mes: string; porDia: Map<string, Oferta>; nivel: (v: number) => string; feriados: string[]; sel: string | null; aoEscolher: (d: string) => void }) {
  const primeiro = mes + '-01', ultimo = ultimoDiaDoMes(mes);
  const vazios = diaDaSemana(primeiro);
  const dias: string[] = [];
  for (let d = primeiro; d <= ultimo; d = somarDias(d, 1)) dias.push(d);
  return (
    <section className="card cal">
      <h4>{mesAno(mes)}</h4>
      <div className="cal-grade">
        {DIA_SEMANA_CURTO.map((d) => <span key={d} className="cab-dia">{d}</span>)}
        {Array.from({ length: vazios }, (_, i) => <span key={'v' + i} />)}
        {dias.map((d) => {
          const o = porDia.get(d);
          const cls = ['dia', o ? nivel(o.precoPorPessoa) : 'sem', feriados.includes(d) ? 'fer' : '', sel === d ? 'sel' : ''].join(' ');
          return o
            ? <button key={d} type="button" className={cls} onClick={() => aoEscolher(d)} aria-label={`${br(d)}: ${reais(o.precoPorPessoa)}`}><b>{Number(d.slice(8))}</b><small>{Math.round(o.precoPorPessoa / 10) * 10 >= 1000 ? (o.precoPorPessoa / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : Math.round(o.precoPorPessoa)}</small></button>
            : <span key={d} className={cls}><b>{Number(d.slice(8))}</b></span>;
        })}
      </div>
    </section>
  );
}

/** Calendário com o menor preço de cada dia de ida (usado também na aba Buscar). */
export function CalendarioMeses({ ofertas, inicio, fim, sel, aoEscolher }: { ofertas: Oferta[]; inicio: string; fim: string; sel: string | null; aoEscolher: (d: string) => void }) {
  const porDia = melhorPorDia(ofertas);
  const valores = [...porDia.values()].map((o) => o.precoPorPessoa).sort((a, b) => a - b);
  const q1 = valores[Math.floor(valores.length / 3)] ?? 0, q2 = valores[Math.floor((valores.length * 2) / 3)] ?? 0;
  const nivel = (v: number) => (v <= q1 ? 'barato' : v <= q2 ? 'medio' : 'caro');
  const feriados = feriadosNoPeriodo(inicio, fim).map((f) => f.data);
  return (
    <>
      <style>{CAL_CSS}</style>
      <div className="legenda-cal"><span><i className="barato" />mais baratos</span><span><i className="medio" />médios</span><span><i className="caro" />mais caros</span><span><i className="feriado" />feriado</span></div>
      <div className="grade">
        {mesesDoPeriodo(inicio, fim).map((m) => <Mes key={m} mes={m} porDia={porDia} nivel={nivel} feriados={feriados} sel={sel} aoEscolher={aoEscolher} />)}
      </div>
    </>
  );
}

function Vizinhos({ dia, porDia }: { dia: string; porDia: Map<string, Oferta> }) {
  const base = porDia.get(dia);
  if (!base) return null;
  const perto = [-3, -2, -1, 1, 2, 3].map((n) => porDia.get(somarDias(dia, n))).filter((o): o is Oferta => !!o);
  if (!perto.length) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <b style={{ fontSize: 14 }}>Datas próximas</b>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
        {perto.map((o) => { const dif = o.precoPorPessoa - base.precoPorPessoa; return <span key={o.ida} className={'chip ' + (dif < 0 ? 'ok' : '')}>{brCurta(o.ida)}: {dif === 0 ? 'mesmo preço' : (dif < 0 ? '−' : '+') + reais(Math.abs(dif))}</span>; })}
      </div>
    </div>
  );
}

const CAL_CSS = `
.cal{padding:14px}
.cal h4{margin:0 0 8px;font:600 15px var(--hf)}
.cal-grade{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
.cab-dia{text-align:center;font-size:11.5px;color:var(--muted);font-weight:600}
.dia{border:0;border-radius:9px;min-height:48px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2px;font-size:12px;line-height:1.15;background:var(--soft);color:var(--muted)}
.dia b{font-size:13px;font-weight:600}
.dia small{font-size:10.5px;font-variant-numeric:tabular-nums}
button.dia{cursor:pointer;color:var(--ink)}
.dia.barato{background:var(--ok-tint);color:var(--ok)}
.dia.medio{background:var(--warn-tint);color:var(--warn)}
.dia.caro{background:var(--accent-tint);color:var(--accent-ink)}
.dia.fer{box-shadow:inset 0 0 0 2px var(--brand)}
.dia.sel{outline:3px solid var(--ink);outline-offset:1px}
.legenda-cal{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;color:var(--muted);margin-bottom:10px}
.legenda-cal span{display:flex;align-items:center;gap:6px}
.legenda-cal i{width:14px;height:14px;border-radius:4px;display:inline-block}
.legenda-cal i.barato{background:var(--ok-tint);border:1px solid var(--ok)}
.legenda-cal i.medio{background:var(--warn-tint);border:1px solid var(--warn)}
.legenda-cal i.caro{background:var(--accent-tint);border:1px solid var(--accent)}
.legenda-cal i.feriado{box-shadow:inset 0 0 0 2px var(--brand)}
`;
