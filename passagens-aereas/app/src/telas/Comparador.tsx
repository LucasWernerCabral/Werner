import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { br, hojeMaceio, somarDias } from '../../../supabase/functions/_shared/datas.ts';
import { custoEfetivo, duracaoTexto, type CustoDeslocamento } from '../../../supabase/functions/_shared/motor.ts';
import { CampoAeroporto, CSS_OFERTAS, OfertaCartao, SeloPreco, reais, rotuloLocal } from '../componentes';
import { useApp } from '../contexto';
import type { Oferta } from '../dados/motor';
import { Cabecalho, Icone, Vazio, mensagem } from '../ui';

/** Distâncias de estrada a partir de Maceió (aproximadas, editáveis). */
const KM_PADRAO: Record<string, number> = { MCZ: 0, REC: 285, AJU: 290, SSA: 580 };

export function Comparador() {
  const { receber, ir } = useApp();
  const [lado, setLado] = useState<Oferta[]>([]);
  const [aba, setAba] = useState<'lado' | 'aeroportos' | 'combinar'>('aeroportos');
  useEffect(() => { const e = receber('comparar'); if (e) { setLado(e.ofertas.slice(0, 3)); setAba('lado'); } }, [receber]);

  return (
    <>
      <style>{CSS_OFERTAS}</style>
      <Cabecalho titulo="Comparador de passagens" texto="Compare ofertas lado a lado, veja se vale sair por outro aeroporto contando a estrada e se compensa combinar companhias diferentes." />
      <div className="abas" role="tablist">
        <button type="button" role="tab" aria-selected={aba === 'lado'} onClick={() => setAba('lado')}>Lado a lado{lado.length ? ` (${lado.length})` : ''}</button>
        <button type="button" role="tab" aria-selected={aba === 'aeroportos'} onClick={() => setAba('aeroportos')}>Aeroportos alternativos</button>
        <button type="button" role="tab" aria-selected={aba === 'combinar'} onClick={() => setAba('combinar')}>Combinar companhias</button>
      </div>
      {aba === 'lado' && (lado.length ? <LadoALado ofertas={lado} aoRemover={(k) => setLado((l) => l.filter((o) => o.chave !== k))} /> : (
        <section className="card"><Vazio icone="comparar">Na pesquisa, toque em “Comparar” em até 3 ofertas e depois em “Comparar lado a lado”.<br />
          <button className="btn pri" type="button" style={{ marginTop: 12 }} onClick={() => ir('pesquisa')}><Icone nome="busca" />Ir para a pesquisa</button></Vazio></section>
      ))}
      {aba === 'aeroportos' && <Aeroportos />}
      {aba === 'combinar' && <Combinar />}
    </>
  );
}

function LadoALado({ ofertas, aoRemover }: { ofertas: Oferta[]; aoRemover: (chave: string) => void }) {
  const menor = Math.min(...ofertas.map((o) => o.precoPorPessoa));
  const linhas: [string, (o: Oferta) => ReactNode][] = [
    ['Rota', (o) => <>{o.origem} → {o.destino}</>],
    ['Datas', (o) => <>{br(o.ida)}{o.volta ? <> a {br(o.volta)}</> : ' (só ida)'}</>],
    ['Preço por pessoa', (o) => <b className="num" style={{ color: o.precoPorPessoa === menor ? 'var(--ok)' : undefined }}>{reais(o.precoPorPessoa)}</b>],
    ['Valor total', (o) => <span className="num">{reais(o.precoTotal)}</span>],
    ['Tipo de preço', (o) => <SeloPreco tipo={o.tipoPreco} />],
    ['Companhia', (o) => o.companhia],
    ['Escalas', (o) => (o.escalas === 0 ? 'Direto' : o.escalas)],
    ['Tempo de viagem', (o) => duracaoTexto(o.duracaoMin) || '—'],
    ['Horários', (o) => (o.partida ? `${o.partida}${o.chegada ? ' → ' + o.chegada : ''}` : '—')],
    ['Bagagem', (o) => o.bagagem || 'Conferir no vendedor'],
    ['Vendedores', (o) => o.vendedores.map((v) => <div key={v.fonte + v.nome}>{v.nome}: {reais(v.precoPorPessoa)}</div>)],
    ['Alteração, cancelamento e parcelamento', () => <span className="muted">Conferir no vendedor antes de comprar</span>],
    ['Avisos', (o) => (o.avisos.length ? o.avisos.map((a) => <div key={a} style={{ color: 'var(--warn)' }}>{a}</div>) : '—')],
  ];
  return (
    <section className="card rolar">
      <table className="tabela" style={{ minWidth: 200 + ofertas.length * 180 }}>
        <thead><tr><th></th>{ofertas.map((o) => <th key={o.chave}><b style={{ color: 'var(--ink)', fontSize: 14.5 }}>{o.destinoNome}</b><br />{o.companhia}</th>)}</tr></thead>
        <tbody>
          {linhas.map(([n, f]) => <tr key={n}><th>{n}</th>{ofertas.map((o) => <td key={o.chave}>{f(o)}</td>)}</tr>)}
          <tr><th></th>{ofertas.map((o) => <td key={o.chave}><a className="btn peq pri" href={o.link} target="_blank" rel="noopener"><Icone nome="externo" tam={16} />Comprar</a> <button className="btn peq leve" type="button" onClick={() => aoRemover(o.chave)}>Tirar</button></td>)}</tr>
        </tbody>
      </table>
    </section>
  );
}

function Aeroportos() {
  const { repo, prefs } = useApp();
  const hoje = hojeMaceio();
  const [dest, setDest] = useState('');
  const [ida, setIda] = useState(somarDias(hoje, 30));
  const [volta, setVolta] = useState(somarDias(hoje, 37));
  const [adultos, setAdultos] = useState(prefs.adultos_padrao);
  const [aeros, setAeros] = useState<Record<string, number>>(() => {
    const base: Record<string, number> = { [prefs.origem_padrao]: 0 };
    for (const a of prefs.aeroportos_proximos) base[a] = KM_PADRAO[a] ?? 300;
    return base;
  });
  const [custo, setCusto] = useState({ litrosPor100: 10, precoLitro: 6.3, pedagio: 0, estacionamentoDia: 40, hospedagem: 0 });
  const [res, setRes] = useState<{ origem: string; o: Oferta | null; efetivo: number | null }[] | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function enviar(ev: FormEvent) {
    ev.preventDefault(); setErro(''); setOcupado(true);
    try {
      if (!dest) throw new Error('Informe o destino.');
      const origens = Object.keys(aeros);
      const r = await repo.pesquisar({ modalidade: 'multiplas_origens', origens, destinos: [dest], ida, volta, adultos });
      setAvisos(r.avisos);
      setRes(origens.map((og) => {
        const o = r.ofertas.filter((x) => x.origem === og).sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0] ?? null;
        const c: CustoDeslocamento | null = aeros[og] ? { km: aeros[og], ...custo } : null;
        return { origem: og, o, efetivo: o ? custoEfetivo(o, c) : null };
      }).sort((a, b) => (a.efetivo ?? 9e9) - (b.efetivo ?? 9e9)));
    } catch (e) { setErro(mensagem(e)); }
    setOcupado(false);
  }

  const base = res?.find((x) => x.origem === prefs.origem_padrao)?.efetivo ?? null;
  return (
    <>
      <form className="card" onSubmit={enviar} style={{ marginBottom: 14 }}>
        <div className="linha">
          <CampoAeroporto rotulo="Destino" valor={dest} aoMudar={setDest} />
          <label className="campo"><span>Ida</span><input type="date" value={ida} min={hoje} onChange={(e) => setIda(e.target.value)} required /></label>
          <label className="campo"><span>Volta</span><input type="date" value={volta} min={ida} onChange={(e) => setVolta(e.target.value)} required /></label>
          <label className="campo"><span>Adultos</span><input type="number" min={1} max={9} value={adultos} onChange={(e) => setAdultos(Number(e.target.value))} /></label>
        </div>
        <div className="campo"><span>Aeroportos de saída e distância de carro (km, só ida)</span>
          <div className="linha">
            {['MCZ', 'REC', 'AJU', 'SSA', ...Object.keys(aeros).filter((a) => !['MCZ', 'REC', 'AJU', 'SSA'].includes(a))].map((a) => {
              const on = a in aeros;
              return (
                <div key={a} style={{ display: 'grid', gap: 4 }}>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600 }}>
                    <input type="checkbox" checked={on} onChange={(e) => setAeros((x) => { const n = { ...x }; if (e.target.checked) n[a] = KM_PADRAO[a] ?? 300; else delete n[a]; return n; })} />
                    {rotuloLocal(a)}
                  </label>
                  {on && <input type="number" min={0} value={aeros[a]} aria-label={`Distância até ${a}`} onChange={(e) => setAeros((x) => ({ ...x, [a]: Number(e.target.value) }))} style={{ minHeight: 40, borderRadius: 10, border: '1px solid var(--line)', padding: '0 10px' }} />}
                </div>
              );
            })}
          </div>
        </div>
        <details style={{ marginBottom: 14 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Custos da estrada</summary>
          <div className="linha" style={{ marginTop: 10 }}>
            <label className="campo"><span>Litros a cada 100 km</span><input type="number" step="0.5" value={custo.litrosPor100} onChange={(e) => setCusto({ ...custo, litrosPor100: Number(e.target.value) })} /></label>
            <label className="campo"><span>Preço do litro (R$)</span><input type="number" step="0.05" value={custo.precoLitro} onChange={(e) => setCusto({ ...custo, precoLitro: Number(e.target.value) })} /></label>
            <label className="campo"><span>Pedágio por trecho (R$)</span><input type="number" value={custo.pedagio} onChange={(e) => setCusto({ ...custo, pedagio: Number(e.target.value) })} /></label>
            <label className="campo"><span>Estacionamento por dia (R$)</span><input type="number" value={custo.estacionamentoDia} onChange={(e) => setCusto({ ...custo, estacionamentoDia: Number(e.target.value) })} /></label>
            <label className="campo"><span>Hospedagem extra (R$)</span><input type="number" value={custo.hospedagem} onChange={(e) => setCusto({ ...custo, hospedagem: Number(e.target.value) })} /></label>
          </div>
        </details>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit" disabled={ocupado}><Icone nome="comparar" />{ocupado ? 'Comparando…' : 'Comparar aeroportos'}</button>
      </form>
      {avisos.map((a) => <div key={a} className="aviso"><Icone nome="info" />{a}</div>)}
      {res && (
        <section className="card rolar">
          <table className="tabela">
            <thead><tr><th>Saindo de</th><th className="num">Passagens (total)</th><th className="num">Estrada</th><th className="num">Custo efetivo</th><th>Diferença</th></tr></thead>
            <tbody>
              {res.map(({ origem, o, efetivo }) => (
                <tr key={origem}>
                  <td><b>{rotuloLocal(origem)}</b>{o && <><br /><small className="muted">{o.companhia} · {o.escalas === 0 ? 'direto' : `${o.escalas} escala(s)`}</small></>}</td>
                  <td className="num">{o ? reais(o.precoTotal) : 'sem oferta'}</td>
                  <td className="num">{o && efetivo !== null ? reais(efetivo - o.precoTotal) : '—'}</td>
                  <td className="num"><b>{reais(efetivo)}</b></td>
                  <td>{base !== null && efetivo !== null && origem !== prefs.origem_padrao ? <span className={'chip ' + (efetivo < base ? 'ok' : 'erro')}>{efetivo < base ? 'economiza ' : 'gasta mais '}{reais(Math.abs(base - efetivo))}</span> : origem === prefs.origem_padrao ? <span className="chip">referência</span> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Estrada = combustível de ida e volta + pedágios + estacionamento pelos dias da viagem + hospedagem extra. Distâncias aproximadas; ajuste se precisar.</p>
        </section>
      )}
    </>
  );
}

function Combinar() {
  const { repo, prefs } = useApp();
  const hoje = hojeMaceio();
  const [o, setO] = useState(prefs.origem_padrao);
  const [d, setD] = useState('');
  const [ida, setIda] = useState(somarDias(hoje, 30));
  const [volta, setVolta] = useState(somarDias(hoje, 37));
  const [adultos, setAdultos] = useState(prefs.adultos_padrao);
  const [res, setRes] = useState<{ rt: Oferta | null; ida: Oferta | null; volta: Oferta | null } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function enviar(ev: FormEvent) {
    ev.preventDefault(); setErro(''); setOcupado(true);
    try {
      if (!d) throw new Error('Informe o destino.');
      const menor = (l: Oferta[]) => [...l].sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0] ?? null;
      const [rt, i, v] = await Promise.all([
        repo.pesquisar({ modalidade: 'tradicional', origens: [o], destinos: [d], ida, volta, adultos }),
        repo.pesquisar({ modalidade: 'tradicional', origens: [o], destinos: [d], ida, somenteIda: true, adultos }),
        repo.pesquisar({ modalidade: 'tradicional', origens: [d], destinos: [o], ida: volta, somenteIda: true, adultos }),
      ]);
      setRes({ rt: menor(rt.ofertas), ida: menor(i.ofertas), volta: menor(v.ofertas) });
    } catch (e) { setErro(mensagem(e)); }
    setOcupado(false);
  }

  const soma = res?.ida && res.volta ? res.ida.precoPorPessoa + res.volta.precoPorPessoa : null;
  const dif = soma !== null && res?.rt ? res.rt.precoPorPessoa - soma : null;
  return (
    <>
      <form className="card" onSubmit={enviar} style={{ marginBottom: 14 }}>
        <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>Compara o melhor bilhete de ida e volta com dois bilhetes só de ida, que podem ser de companhias diferentes (inclusive de baixo custo).</p>
        <div className="linha">
          <CampoAeroporto rotulo="Origem" valor={o} aoMudar={setO} />
          <CampoAeroporto rotulo="Destino" valor={d} aoMudar={setD} />
          <label className="campo"><span>Ida</span><input type="date" value={ida} min={hoje} onChange={(e) => setIda(e.target.value)} required /></label>
          <label className="campo"><span>Volta</span><input type="date" value={volta} min={ida} onChange={(e) => setVolta(e.target.value)} required /></label>
          <label className="campo"><span>Adultos</span><input type="number" min={1} max={9} value={adultos} onChange={(e) => setAdultos(Number(e.target.value))} /></label>
        </div>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit" disabled={ocupado}><Icone nome="comparar" />{ocupado ? 'Comparando…' : 'Comparar'}</button>
      </form>
      {res && (
        <>
          {dif !== null && (
            <div className={'aviso' + (dif > 0 ? ' info' : '')}><Icone nome={dif > 0 ? 'ok' : 'info'} />
              {dif > 0 ? `Dois bilhetes separados saem ${reais(dif)} mais baratos por pessoa (${reais(dif * adultos)} no total). Veja os riscos abaixo antes de decidir.` : `O bilhete de ida e volta sai ${reais(-dif)} mais barato por pessoa.`}
            </div>
          )}
          <div className="ofertas">
            {res.rt ? <OfertaCartao o={res.rt} /> : <section className="card"><Vazio>Nenhum bilhete de ida e volta encontrado.</Vazio></section>}
            {res.ida && <OfertaCartao o={{ ...res.ida, avisos: [...res.ida.avisos, 'Bilhete separado: só ida'] }} />}
            {res.volta && <OfertaCartao o={{ ...res.volta, avisos: [...res.volta.avisos, 'Bilhete separado: só volta'] }} />}
          </div>
          {soma !== null && (
            <div className="aviso" style={{ marginTop: 14 }}><Icone nome="alerta" />
              <span>Com bilhetes separados, se o primeiro voo atrasar a outra companhia não tem obrigação de remarcar; pode ser preciso fazer novo check-in, retirar e despachar a bagagem de novo, e as regras de bagagem podem ser diferentes em cada trecho.</span>
            </div>
          )}
        </>
      )}
    </>
  );
}

