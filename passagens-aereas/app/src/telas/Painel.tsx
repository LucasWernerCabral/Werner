import { useApp } from '../contexto';
import { NOME_CATEGORIA } from '../dados/sementes';
import type { CategoriaFonte } from '../dados/tipos';
import { FASES, FASE_ATUAL } from '../modulos';
import { Cabecalho, Icone, Vazio, haQuanto, useCarregar } from '../ui';

const css = `
.fases{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin:6px 0 4px}
.fases .f{border-radius:12px;padding:10px;background:var(--soft);min-height:92px;display:flex;flex-direction:column;gap:4px}
.fases .f b{font:700 13px var(--hf);color:var(--ink2)}
.fases .f span{font-size:12.5px;color:var(--muted);line-height:1.3}
.fases .f.feita{background:var(--brand);color:#fff}
.fases .f.feita b,.fases .f.feita span{color:#fff}
.fases .f.prox{background:var(--accent-tint);outline:2px solid color-mix(in srgb,var(--accent) 45%,transparent)}
.fases .f.prox b{color:var(--accent-ink)}
@media (max-width:760px){.fases{grid-template-columns:minmax(0,1fr)}.fases .f{min-height:0;flex-direction:row;align-items:baseline;gap:10px}.fases .f b{min-width:62px}}
.hero{background:linear-gradient(150deg,#0b3b4f,#0e5c6b 60%,#0d9488);color:#fff;border:0}
.hero h2{color:#fff}
.hero .sub{color:#cdeeea;margin:-6px 0 14px;font-size:14.5px}
.hero .fases .f{background:rgba(255,255,255,.1)}
.hero .fases .f b{color:#fff}.hero .fases .f span{color:#cfe9e6}
.hero .fases .f.feita{background:#fff}.hero .fases .f.feita b{color:#0b3b4f}.hero .fases .f.feita span{color:#335a63}
.hero .fases .f.prox{background:#f97316;outline:0}.hero .fases .f.prox b,.hero .fases .f.prox span{color:#fff}
.kpis{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;box-shadow:var(--sh)}
.kpi .rot{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:13.5px;font-weight:500}
.kpi .rot svg{color:var(--brand-ink)}
.kpi strong{display:block;font:700 clamp(26px,5vw,34px)/1.1 var(--hf);margin-top:8px;color:var(--ink)}
.kpi small{color:var(--muted);font-size:13px}
.futuros{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr))}
.futuro{display:flex;align-items:center;gap:10px;padding:12px;border-radius:12px;border:1px dashed var(--line)}
.futuro b{font-size:14px;font-weight:600;color:var(--ink2);flex:1}
.futuro em{font-style:normal;font:600 18px var(--hf);color:var(--muted)}
.cats{display:grid;gap:8px}
.cat{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;align-items:center;font-size:14px}
.cat .barra{grid-column:1/-1;height:8px;border-radius:99px;background:var(--soft);overflow:hidden}
.cat .barra i{display:block;height:100%;background:var(--brand);border-radius:99px}
`;

const FUTUROS: [string, number][] = [
  ['Pesquisas realizadas', 2], ['Menor preço nacional', 3], ['Menor preço internacional', 3], ['Oportunidades identificadas', 3],
  ['Tarefas ativas e pausadas', 4], ['Próximas pesquisas programadas', 4], ['Alertas enviados', 5], ['Economia potencial', 3],
  ['Ranking de destinos nacionais', 3], ['Ranking de destinos internacionais', 3], ['Evolução dos preços', 6], ['Custos das integrações', 2],
];

export function Painel() {
  const { repo, eu, projeto, versao, podeEditar } = useApp();
  const { dados, erro } = useCarregar(async () => {
    const [membros, contatos, fontes, atividades, pref] = await Promise.all([
      repo.membros(projeto.id), repo.contatos(projeto.id), repo.fontes(), repo.atividades(8), repo.preferencias(),
    ]);
    return { membros, contatos, fontes, atividades, pref };
  }, [repo, projeto.id, versao]);

  const primeiro = eu.nome.split(' ')[0];
  if (erro) return <div className="aviso"><Icone nome="alerta" />{erro}</div>;
  const d = dados;
  const ativos = d?.contatos.filter((c) => c.ativo) ?? [];
  const comConsent = ativos.filter((c) => c.consentimento_em).length;
  const habilitadas = d?.fontes.filter((f) => f.habilitada).length ?? 0;
  const conectadas = d?.fontes.filter((f) => f.situacao === 'conectada').length ?? 0;
  const porCat = new Map<CategoriaFonte, number>();
  d?.fontes.forEach((f) => porCat.set(f.categoria, (porCat.get(f.categoria) ?? 0) + 1));
  const maxCat = Math.max(1, ...porCat.values());

  return (
    <>
      <style>{css}</style>
      <Cabecalho titulo={`Olá, ${primeiro}`} texto={`${projeto.nome} · a estrutura da plataforma está pronta; a pesquisa de passagens entra na Fase 2.`}>
        {podeEditar && <a className="btn pri" href="#contatos"><Icone nome="whatsapp" />Contatos</a>}
        <a className="btn" href="#explorador"><Icone nome="globo" />Explorador</a>
      </Cabecalho>

      <div className="pilha">
        <section className="card hero">
          <h2><Icone nome="aviao" />Andamento do projeto</h2>
          <p className="sub">Fase {FASE_ATUAL} de 7 concluída. Próxima: {FASES[FASE_ATUAL].nome.toLowerCase()}.</p>
          <div className="fases">
            {FASES.map((f) => (
              <div key={f.n} className={'f' + (f.n <= FASE_ATUAL ? ' feita' : f.n === FASE_ATUAL + 1 ? ' prox' : '')}>
                <b>Fase {f.n}</b><span>{f.nome}</span>
              </div>
            ))}
          </div>
        </section>

        <div className="kpis">
          <div className="kpi"><div className="rot"><Icone nome="pessoas" />Pessoas com acesso</div><strong className="num">{d ? d.membros.length : '…'}</strong><small>neste projeto</small></div>
          <div className="kpi"><div className="rot"><Icone nome="whatsapp" />Contatos do WhatsApp</div><strong className="num">{d ? ativos.length : '…'}</strong>
            <small>{d ? (comConsent === ativos.length ? 'todos com consentimento' : `${ativos.length - comConsent} com consentimento pendente`) : ''}</small></div>
          <div className="kpi"><div className="rot"><Icone nome="tomada" />Fontes cadastradas</div><strong className="num">{d ? d.fontes.length : '…'}</strong>
            <small>{habilitadas} habilitadas · {conectadas} conectadas</small></div>
          <div className="kpi"><div className="rot"><Icone nome="mapa" />Origem padrão</div><strong>{d ? d.pref.origem_padrao : '…'}</strong>
            <small>{d && d.pref.aeroportos_proximos.length ? 'e também ' + d.pref.aeroportos_proximos.join(', ') : 'sem aeroportos próximos'}</small></div>
        </div>

        <div className="dupla">
          <section className="card">
            <h2><Icone nome="relogio" />Últimas atividades<a className="mais" href="#configuracoes">Ver todas</a></h2>
            {!d ? <Vazio>Carregando…</Vazio> : d.atividades.length === 0 ? <Vazio>Nenhuma atividade ainda.</Vazio> : (
              <div className="lista">
                {d.atividades.map((a) => (
                  <div className="item" key={a.id}>
                    <div className="txt"><b style={{ fontWeight: 500 }}>{a.detalhe}</b><small>{haQuanto(a.criado_em)}</small></div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="card">
            <h2><Icone nome="tomada" />Fontes de pesquisa<a className="mais" href="#integracoes">Abrir</a></h2>
            {!d ? <Vazio>Carregando…</Vazio> : (
              <div className="cats">
                {[...porCat.entries()].map(([c, n]) => (
                  <div className="cat" key={c}><span>{NOME_CATEGORIA[c]}</span><span className="num muted">{n}</span><div className="barra"><i style={{ width: `${(n / maxCat) * 100}%` }} /></div></div>
                ))}
                <p className="muted" style={{ fontSize: 13.5, margin: '6px 0 0' }}>Nenhuma fonte está conectada ainda: as conexões começam na Fase 2.</p>
              </div>
            )}
          </section>
        </div>

        <section className="card">
          <h2><Icone nome="grafico" />Indicadores das próximas fases</h2>
          <div className="futuros">
            {FUTUROS.map(([nome, fase]) => (
              <div className="futuro" key={nome}><b>{nome}</b><em>—</em><span className="chip">Fase {fase}</span></div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
