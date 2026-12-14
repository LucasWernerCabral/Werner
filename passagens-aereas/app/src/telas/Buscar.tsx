// Aba Buscar: uma tela só para "qualquer lugar" ou "um destino", com o mínimo de campos.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { br, hojeMaceio, NOME_MES, somarDias, ultimoDiaDoMes } from '../../../supabase/functions/_shared/datas.ts';
import { CampoAeroporto, CSS_OFERTAS, OfertaCartao, reais, rotuloLocal } from '../componentes';
import { useApp } from '../contexto';
import type { Oferta, ParametrosPesquisa, ResultadoPesquisa } from '../dados/motor';
import { Icone, Vazio, mensagem } from '../ui';
import { nomeDaBusca, vigiarBusca } from '../vigiar';
import { CalendarioMeses } from './Calendario';
import { CSS_RANKING, Ranking } from './Explorador';
import { MapaDestinos } from './Mapa';

type Modo = 'qualquer' | 'destino';
type Quando = 'mes' | 'datas';
const DURACOES: { rot: string; min: number; max: number }[] = [
  { rot: 'Fim de semana', min: 2, max: 4 }, { rot: 'Uma semana', min: 6, max: 8 }, { rot: '10 dias', min: 9, max: 12 }, { rot: 'Duas semanas', min: 13, max: 16 },
];

function proximosMeses(hoje: string, n = 6): string[] {
  const out: string[] = [];
  let m = hoje.slice(0, 7);
  for (let i = 0; i < n; i++) { out.push(m); m = somarDias(ultimoDiaDoMes(m), 1).slice(0, 7); }
  return out;
}
const nomeMes = (m: string) => { const n = NOME_MES[Number(m.slice(5)) - 1]; return n[0].toUpperCase() + n.slice(1, 3); };

export function Buscar() {
  const { repo, prefs, avisar, ir, receber } = useApp();
  const hoje = hojeMaceio();
  const meses = useMemo(() => proximosMeses(hoje), [hoje]);
  const [modo, setModo] = useState<Modo>('qualquer');
  const [origem, setOrigem] = useState(prefs.origem_padrao);
  const [dest, setDest] = useState('');
  const [quando, setQuando] = useState<Quando>('datas');
  const [mes, setMes] = useState(meses[1] ?? meses[0]);
  const [ida, setIda] = useState(somarDias(hoje, 30));
  const [volta, setVolta] = useState<string>(somarDias(hoje, 37));
  const [soIda, setSoIda] = useState(false);
  const [dur, setDur] = useState(1);
  const [adultos, setAdultos] = useState(prefs.adultos_padrao);
  const [mais, setMais] = useState(false);
  const [durExtra, setDurExtra] = useState<{ min: number; max: number } | null>(null);
  const [orcamento, setOrcamento] = useState('');
  const [direto, setDireto] = useState(false);
  const [escopo, setEscopo] = useState<'ambos' | 'nacional' | 'internacional'>('ambos');
  const [r, setR] = useState<ResultadoPesquisa | null>(null);
  const [anterior, setAnterior] = useState<ResultadoPesquisa | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  function montar(): ParametrosPesquisa {
    const base = { origens: [origem], adultos, orcamentoPorPessoa: orcamento ? Number(orcamento) : undefined, maxEscalas: direto ? 0 : undefined };
    const ini = mes < hoje.slice(0, 7) ? hoje : mes === hoje.slice(0, 7) ? somarDias(hoje, 1) : mes + '-01';
    const d = dur < 0 && durExtra ? durExtra : DURACOES[Math.max(0, dur)];
    if (modo === 'qualquer') return { ...base, modalidade: 'exploratoria', destinos: [], escopo, periodoInicio: ini, periodoFim: ultimoDiaDoMes(mes), duracaoMin: d.min, duracaoMax: d.max };
    if (quando === 'datas') return { ...base, modalidade: 'tradicional', destinos: [dest], ida, volta: soIda ? undefined : volta, somenteIda: soIda };
    return { ...base, modalidade: 'flexivel', destinos: [dest], periodoInicio: ini, periodoFim: ultimoDiaDoMes(mes), duracaoMin: d.min, duracaoMax: d.max };
  }

  async function rodar(p: ParametrosPesquisa, guardarAnterior = false) {
    setErro(''); setOcupado(true);
    try {
      if (!p.origens[0]) throw new Error('Diga de onde vocês saem.');
      if (p.modalidade !== 'exploratoria' && !p.destinos[0]) throw new Error('Diga para onde querem ir.');
      const res = await repo.pesquisar(p);
      setAnterior(guardarAnterior ? r : null);
      setR(res);
      setTimeout(() => document.getElementById('resultados')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    } catch (e) { setErro(mensagem(e)); }
    setOcupado(false);
  }

  // Busca vinda do Início (frase escrita) ou de outra tela
  useEffect(() => {
    const e = receber('pesquisa');
    if (!e) return;
    const p = e.parametros;
    if (!['exploratoria', 'tradicional', 'flexivel'].includes(p.modalidade)) { ir('pesquisa', e); return; }
    setOrigem(p.origens[0] ?? prefs.origem_padrao);
    setAdultos(p.adultos);
    if (p.orcamentoPorPessoa) { setOrcamento(String(p.orcamentoPorPessoa)); setMais(true); }
    if (p.maxEscalas === 0) setDireto(true);
    if (p.modalidade === 'exploratoria') { setModo('qualquer'); if (p.escopo) setEscopo(p.escopo); }
    else { setModo('destino'); setDest(p.destinos[0] ?? ''); }
    if (p.modalidade === 'tradicional') { setQuando('datas'); if (p.ida) { setIda(p.ida); if (p.volta) setVolta(p.volta); setSoIda(!p.volta); } }
    else { if (p.modalidade === 'flexivel') setQuando('mes'); if (p.periodoInicio) setMes(p.periodoInicio.slice(0, 7)); }
    if (p.duracaoMin) {
      const min = p.duracaoMin, max = p.duracaoMax ?? p.duracaoMin;
      const i = DURACOES.findIndex((d) => min >= d.min && max <= d.max);
      if (i >= 0) { setDur(i); setDurExtra(null); } else { setDur(-1); setDurExtra({ min, max }); }
    }
    if (e.rodar) rodar(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function vigiar() {
    if (!r) return;
    try {
      const t = await vigiarBusca(repo, r.parametros);
      avisar(`Pronto! Vou vigiar "${t.nome}" todo dia e aviso no WhatsApp quando o preço baixar.`);
    } catch (e) { avisar(mensagem(e)); }
  }

  function conferir(o: Oferta) {
    const p: ParametrosPesquisa = { modalidade: 'tradicional', origens: [o.origem], destinos: [o.destino], adultos: o.adultos, ida: o.ida, volta: o.volta };
    rodar(p, true);
  }

  function enviar(ev: FormEvent) { ev.preventDefault(); rodar(montar()); }

  return (
    <>
      <style>{CSS_OFERTAS + CSS_RANKING + CSS_BUSCAR}</style>
      <form className="card busca" onSubmit={enviar}>
        <div className="seg" role="tablist" aria-label="Para onde">
          <button type="button" role="tab" aria-selected={modo === 'qualquer'} onClick={() => setModo('qualquer')}><Icone nome="globo" />Qualquer lugar</button>
          <button type="button" role="tab" aria-selected={modo === 'destino'} onClick={() => setModo('destino')}><Icone nome="aviao" />Um destino</button>
        </div>

        <div className="linha lugares">
          <CampoAeroporto rotulo="Saindo de" valor={origem} aoMudar={setOrigem} />
          {modo === 'destino' && <CampoAeroporto rotulo="Indo para" valor={dest} aoMudar={setDest} />}
        </div>

        {modo === 'destino' && (
          <div className="seg pequeno" role="tablist" aria-label="Quando">
            <button type="button" role="tab" aria-selected={quando === 'datas'} onClick={() => setQuando('datas')}>Datas certas</button>
            <button type="button" role="tab" aria-selected={quando === 'mes'} onClick={() => setQuando('mes')}>Datas flexíveis</button>
          </div>
        )}

        {modo === 'destino' && quando === 'datas' ? (
          <div className="linha">
            <label className="campo"><span>Ida</span><input type="date" value={ida} min={hoje} onChange={(e) => setIda(e.target.value)} required /></label>
            {!soIda && <label className="campo"><span>Volta</span><input type="date" value={volta} min={ida} onChange={(e) => setVolta(e.target.value)} required /></label>}
          </div>
        ) : (
          <>
            <div className="campo"><span>Em que mês?</span>
              <div className="chips-escolha">{meses.map((m) => <button key={m} type="button" aria-pressed={mes === m} onClick={() => setMes(m)}>{nomeMes(m)}<small>{m.slice(2, 4)}</small></button>)}</div>
            </div>
            <div className="campo"><span>Quanto tempo de viagem?</span>
              <div className="chips-escolha">
                {DURACOES.map((d, i) => <button key={d.rot} type="button" aria-pressed={dur === i} onClick={() => setDur(i)}>{d.rot}</button>)}
                {durExtra && <button type="button" aria-pressed={dur === -1} onClick={() => setDur(-1)}>{durExtra.min === durExtra.max ? `${durExtra.min} dias` : `${durExtra.min} a ${durExtra.max} dias`}</button>}
              </div>
            </div>
          </>
        )}

        <div className="campo"><span>Quantas pessoas?</span>
          <div className="contador">
            <button type="button" aria-label="Menos uma pessoa" onClick={() => setAdultos((a) => Math.max(1, a - 1))}><Icone nome="menos" /></button>
            <b aria-live="polite">{adultos} {adultos === 1 ? 'adulto' : 'adultos'}</b>
            <button type="button" aria-label="Mais uma pessoa" onClick={() => setAdultos((a) => Math.min(9, a + 1))}><Icone nome="mais" /></button>
          </div>
        </div>

        <button type="button" className="mais-opcoes" aria-expanded={mais} onClick={() => setMais(!mais)}>{mais ? 'Menos opções' : 'Mais opções'} <Icone nome="seta" tam={14} /></button>
        {mais && (
          <div className="opcoes">
            <label className="campo"><span>Até quanto por pessoa</span><input type="number" min={0} step={50} value={orcamento} onChange={(e) => setOrcamento(e.target.value)} placeholder="Sem limite" /></label>
            {modo === 'qualquer' && (
              <div className="campo"><span>Onde</span>
                <div className="chips-escolha">
                  {([['ambos', 'Brasil e exterior'], ['nacional', 'Só Brasil'], ['internacional', 'Só exterior']] as const).map(([v, n]) => <button key={v} type="button" aria-pressed={escopo === v} onClick={() => setEscopo(v)}>{n}</button>)}
                </div>
              </div>
            )}
            <label className="check"><input type="checkbox" checked={direto} onChange={(e) => setDireto(e.target.checked)} />Só voos diretos</label>
            {modo === 'destino' && quando === 'datas' && <label className="check"><input type="checkbox" checked={soIda} onChange={(e) => setSoIda(e.target.checked)} />Só ida</label>}
            <button type="button" className="link" onClick={() => ir('pesquisa')}>Outras buscas: vários destinos, vários aeroportos, volta por outra cidade</button>
          </div>
        )}

        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri grande" type="submit" disabled={ocupado}><Icone nome="busca" />{ocupado ? 'Procurando…' : 'Procurar passagens'}</button>
      </form>

      <div id="resultados">
        {r && <Resultado r={r} anterior={anterior} aoVoltar={() => { setR(anterior); setAnterior(null); }} aoConferir={conferir} aoVigiar={vigiar} />}
      </div>
    </>
  );
}

function Resultado({ r, anterior, aoVoltar, aoConferir, aoVigiar }: { r: ResultadoPesquisa; anterior: ResultadoPesquisa | null; aoVoltar: () => void; aoConferir: (o: Oferta) => void; aoVigiar: () => void }) {
  const p = r.parametros;
  const [vista, setVista] = useState<'lista' | 'mapa'>('lista');
  const [aba, setAba] = useState<'nacional' | 'internacional'>(p.escopo === 'internacional' ? 'internacional' : 'nacional');
  const [sel, setSel] = useState<Oferta | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const ordenadas = useMemo(() => [...r.ofertas].sort((a, b) => a.precoPorPessoa - b.precoPorPessoa), [r]);
  const melhor = ordenadas[0];

  return (
    <section className="resultado">
      {anterior && <button type="button" className="btn peq leve" onClick={aoVoltar}><Icone nome="voltar" tam={16} />Voltar aos destinos</button>}
      <div className="res-topo">
        <div style={{ minWidth: 0 }}>
          <h2>{nomeDaBusca(p)}</h2>
          <p className="muted">{r.ofertas.length ? `${r.ofertas.length} ${r.ofertas.length === 1 ? 'opção' : 'opções'} · a partir de ${reais(melhor.precoPorPessoa)} por pessoa` : 'Nada encontrado'} · {p.adultos} {p.adultos === 1 ? 'adulto' : 'adultos'}</p>
        </div>
        {r.ofertas.length > 0 && <button type="button" className="btn pri" onClick={aoVigiar}><Icone nome="sino" />Me avise se baixar</button>}
      </div>
      {r.avisos.map((a) => <div key={a} className="aviso"><Icone nome="info" />{a}</div>)}

      {!r.ofertas.length ? <section className="card"><Vazio icone="busca">{p.modalidade === 'flexivel' ? 'Para essa rota não achei preços por período. Tente com datas certas.' : 'Nenhuma passagem encontrada. Tente outro mês ou outras datas.'}</Vazio></section>
        : p.modalidade === 'exploratoria' ? (
          <>
            <div className="res-ctrl">
              <div className="abas" role="tablist">
                <button type="button" role="tab" aria-selected={aba === 'nacional'} onClick={() => setAba('nacional')}>Brasil ({r.ofertas.filter((o) => o.nacional).length})</button>
                <button type="button" role="tab" aria-selected={aba === 'internacional'} onClick={() => setAba('internacional')}>Exterior ({r.ofertas.filter((o) => !o.nacional).length})</button>
              </div>
              <div className="abas" role="tablist">
                <button type="button" role="tab" aria-selected={vista === 'lista'} onClick={() => setVista('lista')}>Lista</button>
                <button type="button" role="tab" aria-selected={vista === 'mapa'} onClick={() => setVista('mapa')}>Mapa</button>
              </div>
            </div>
            {vista === 'mapa' ? (
              <>
                <MapaDestinos ofertas={ordenadas.filter((o) => (aba === 'nacional') === o.nacional)} origem={p.origens[0]} selecionado={sel?.destino} aoEscolher={setSel} />
                {sel && <div style={{ marginTop: 12 }}><OfertaCartao o={sel}><button className="btn peq" type="button" onClick={() => aoConferir(sel)}>Ver voos</button></OfertaCartao></div>}
              </>
            ) : (
              <section className="card"><Ranking ofertas={ordenadas.filter((o) => (aba === 'nacional') === o.nacional)} aoAbrir={aoConferir} rotuloAbrir="Ver voos" /></section>
            )}
          </>
        ) : p.modalidade === 'flexivel' ? (
          <>
            <CalendarioMeses ofertas={r.ofertas} inicio={p.periodoInicio!} fim={p.periodoFim!} sel={dia} aoEscolher={setDia} />
            <h3 className="sub">{dia ? `Saindo em ${br(dia)}` : 'As datas mais baratas'}</h3>
            <div className="ofertas">
              {(dia ? ordenadas.filter((o) => o.ida === dia) : ordenadas).slice(0, 6).map((o) => (
                <OfertaCartao key={o.chave} o={o}><button className="btn peq" type="button" onClick={() => aoConferir(o)}>Ver voos dessas datas</button></OfertaCartao>
              ))}
            </div>
          </>
        ) : (
          <div className="ofertas">{ordenadas.slice(0, 40).map((o) => <OfertaCartao key={o.chave} o={o} />)}</div>
        )}
      <p className="muted" style={{ fontSize: 13 }}>Saindo de {rotuloLocal(p.origens[0])}. Preços por pessoa; podem mudar até a compra.</p>
    </section>
  );
}

const CSS_BUSCAR = `
.busca{display:grid;gap:4px;max-width:760px;margin:0 auto 18px}
.seg{display:grid;grid-template-columns:1fr 1fr;gap:6px;background:var(--soft);padding:5px;border-radius:14px;margin-bottom:14px}
.seg button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:52px;border:0;border-radius:11px;background:none;font-weight:600;font-size:16px;color:var(--muted);cursor:pointer}
.seg button{white-space:nowrap;padding:0 8px}
@media (max-width:560px){.busca .lugares{grid-template-columns:1fr}}
@media (max-width:420px){.seg button{font-size:15px;gap:6px}.seg button svg{width:18px;height:18px}}
.seg button[aria-selected=true]{background:var(--card);color:var(--ink);box-shadow:var(--sh)}
.seg.pequeno button{min-height:44px;font-size:15px}
.chips-escolha{display:flex;flex-wrap:wrap;gap:8px}
.chips-escolha button{min-height:46px;padding:0 16px;border-radius:999px;border:1.5px solid var(--line);background:var(--card);font-weight:600;cursor:pointer;display:flex;align-items:center;gap:6px}
.chips-escolha button small{color:var(--muted);font-weight:500}
.chips-escolha button[aria-pressed=true]{border-color:var(--brand);background:var(--tint);color:var(--brand-ink)}
.chips-escolha button[aria-pressed=true] small{color:var(--brand-ink)}
.contador{display:flex;align-items:center;gap:14px}
.contador button{width:48px;height:48px;border-radius:50%;border:1.5px solid var(--line);background:var(--card);display:grid;place-items:center;cursor:pointer}
.contador b{min-width:96px;text-align:center;font-size:17px}
.mais-opcoes{justify-self:start;background:none;border:0;color:var(--brand-ink);font-weight:600;cursor:pointer;display:flex;align-items:center;gap:6px;padding:8px 0;min-height:44px}
.mais-opcoes[aria-expanded=true] svg{transform:rotate(90deg)}
.opcoes{display:grid;gap:10px;padding:12px;border-radius:14px;background:var(--soft);margin-bottom:8px}
.check{display:flex;align-items:center;gap:10px;min-height:40px}
.check input{width:20px;height:20px}
.link{justify-self:start;background:none;border:0;color:var(--brand-ink);text-decoration:underline;cursor:pointer;padding:4px 0;text-align:left}
.btn.grande{min-height:56px;font-size:17px;justify-content:center;margin-top:8px}
.resultado{display:grid;gap:12px;max-width:1000px;margin:0 auto}
.res-topo{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.res-topo h2{font-size:clamp(19px,3vw,24px)}
.res-topo p{margin:4px 0 0}
.res-ctrl{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between}
.res-ctrl .abas{margin:0}
.sub{font-size:17px;margin-top:6px}
`;
