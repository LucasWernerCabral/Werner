import { useEffect, useState } from 'react';
import { serie } from '../../../supabase/functions/_shared/analise.ts';
import { br, brCurta, hojeMaceio } from '../../../supabase/functions/_shared/datas.ts';
import { NOME_ALERTA } from '../../../supabase/functions/_shared/alertas.ts';
import { GraficoLinha, reais, rotuloLocal } from '../componentes';
import { useApp } from '../contexto';
import type { Alerta, Oferta, PontoHistorico, Tarefa } from '../dados/motor';
import type { Atividade, StatusServidor, UsoIntegracao } from '../dados/tipos';
import { FASES } from '../modulos';
import { Cabecalho, Icone, Vazio, dataHora, haQuanto } from '../ui';
import { descreverChave } from './Historico';

interface Dados {
  pesquisas: number; tarefas: Tarefa[]; alertas: Alerta[]; enviados: number; atividades: Atividade[]; uso: UsoIntegracao[]; status: StatusServidor;
  ranking: { nac: Oferta[]; int: Oferta[]; quando: string } | null; evolucao: { titulo: string; sub: string; pontos: PontoHistorico[] } | null; custoMsgs: number;
}

const DIAS: [number, string][] = [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [0, 'Tudo']];

export function Painel() {
  const { repo, versao, ir } = useApp();
  const demo = repo.modo === 'demo';
  const [d, setD] = useState<Dados | null>(null);
  const [dias, setDias] = useState(30);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [ps, tarefas, alertas, msgs, atividades, uso, status, rotas] = await Promise.all([
        repo.pesquisasRecentes(1000), repo.tarefas(), repo.alertas(1000), repo.mensagens(1000), repo.atividades(8), repo.uso(), repo.statusServidor(), repo.rotasMonitoradas(),
      ]);
      const desde = dias ? Date.now() - dias * 864e5 : 0;
      const exp = ps.find((p) => p.parametros.modalidade === 'exploratoria');
      let ranking: Dados['ranking'] = null;
      if (exp) {
        const r = await repo.resultadoDaPesquisa(exp.id);
        if (r) { const ord = [...r.ofertas].sort((a, b) => a.precoPorPessoa - b.precoPorPessoa); ranking = { nac: ord.filter((o) => o.nacional).slice(0, 5), int: ord.filter((o) => !o.nacional).slice(0, 5), quando: exp.criadoEm }; }
      }
      const top = rotas[0];
      const evolucao = top ? { titulo: `${top.origem} → ${rotuloLocal(top.destino)}`, sub: descreverChave(top.chaveRota), pontos: await repo.historico(top.chaveRota) } : null;
      const mes = hojeMaceio().slice(0, 7);
      if (vivo) setD({
        pesquisas: ps.filter((p) => Date.parse(p.criadoEm) >= desde).length, tarefas, alertas: alertas.filter((a) => Date.parse(a.criadoEm) >= desde),
        enviados: msgs.filter((m) => Date.parse(m.criadoEm) >= desde && ['enviada', 'entregue', 'lida', 'simulada'].includes(m.status)).length,
        atividades, uso: uso.filter((u) => u.mes === mes), status, ranking, evolucao,
        custoMsgs: msgs.filter((m) => m.criadoEm.slice(0, 7) === mes).reduce((s, m) => s + (m.custoEstimado || 0), 0),
      });
    })();
    return () => { vivo = false; };
  }, [repo, versao, dias]);

  if (!d) return <p className="muted">Carregando…</p>;
  const ativas = d.tarefas.filter((t) => t.status === 'ativa');
  const pausadas = d.tarefas.filter((t) => t.status === 'pausada').length;
  const economia = d.alertas.reduce((s, a) => s + (a.economiaPorPessoa ?? 0) * a.oferta.adultos, 0);
  const menorNac = d.alertas.filter((a) => a.oferta.nacional).sort((a, b) => a.oferta.precoPorPessoa - b.oferta.precoPorPessoa)[0]?.oferta ?? d.ranking?.nac[0];
  const menorInt = d.alertas.filter((a) => !a.oferta.nacional).sort((a, b) => a.oferta.precoPorPessoa - b.oferta.precoPorPessoa)[0]?.oferta ?? d.ranking?.int[0];
  const proximas = ativas.filter((t) => t.proximaExecucao).sort((a, b) => a.proximaExecucao!.localeCompare(b.proximaExecucao!)).slice(0, 5);
  const consultas = d.uso.reduce((s, u) => s + u.consultas, 0);
  const custo = d.uso.reduce((s, u) => s + u.custoEstimado, 0) + d.custoMsgs;

  return (
    <>
      <style>{PAINEL_CSS}</style>
      <Cabecalho titulo="Dashboard geral" texto="O que as pesquisas e os monitoramentos encontraram, o que vem por aí e como estão as integrações.">
        <div className="abas" role="tablist" style={{ margin: 0 }}>
          {DIAS.map(([n, r]) => <button key={n} type="button" role="tab" aria-selected={dias === n} onClick={() => setDias(n)}>{r}</button>)}
        </div>
      </Cabecalho>

      <div className="kpis" style={{ marginBottom: 14 }}>
        <Kpi icone="busca" rot="Pesquisas" v={String(d.pesquisas)} sub="no período" />
        <Kpi icone="relogio" rot="Tarefas" v={String(d.tarefas.length)} sub={`${ativas.length} ativas · ${pausadas} pausadas`} />
        <Kpi icone="sino" rot="Oportunidades" v={String(d.alertas.length)} sub={`${d.enviados} mensagens enviadas`} />
        <Kpi icone="estrela" rot="Economia potencial" v={reais(economia)} sub="soma das quedas, todos os passageiros" />
        <Kpi icone="aviao" rot="Menor nacional" v={menorNac ? reais(menorNac.precoPorPessoa) : '—'} sub={menorNac ? `${menorNac.destinoNome} · ${brCurta(menorNac.ida)}` : 'sem dados'} />
        <Kpi icone="globo" rot="Menor internacional" v={menorInt ? reais(menorInt.precoPorPessoa) : '—'} sub={menorInt ? `${menorInt.destinoNome} · ${brCurta(menorInt.ida)}` : 'sem dados'} />
      </div>

      <div className="dupla" style={{ marginBottom: 14 }}>
        <section className="card">
          <div className="cab-sec"><h3>Últimas oportunidades</h3><button className="btn peq leve" type="button" onClick={() => ir('alertas')}>Ver todas</button></div>
          {!d.alertas.length ? <Vazio icone="sino">Nenhuma no período.</Vazio> : (
            <div className="lista">
              {d.alertas.slice(0, 5).map((a) => (
                <div className="item" key={a.id}>
                  <div className="txt"><b>{a.oferta.origem} → {a.oferta.destinoNome}</b><small>{NOME_ALERTA[a.tipo]} · {br(a.oferta.ida)}{a.oferta.volta ? ` a ${br(a.oferta.volta)}` : ''} · {haQuanto(a.criadoEm)}</small></div>
                  <div style={{ textAlign: 'right' }}><b className="num">{reais(a.oferta.precoPorPessoa)}</b>{a.economiaPorPessoa ? <small style={{ display: 'block', color: 'var(--ok)', fontSize: 12.5 }}>−{reais(a.economiaPorPessoa)}</small> : null}</div>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <div className="cab-sec"><h3>Próximas pesquisas</h3><button className="btn peq leve" type="button" onClick={() => ir('tarefas')}>Tarefas</button></div>
          {!proximas.length ? <Vazio icone="relogio">Nenhuma tarefa ativa com horário.</Vazio> : (
            <div className="lista">{proximas.map((t) => <div className="item" key={t.id}><div className="txt"><b>{t.nome}</b><small>{t.ultimaExecucao ? 'última: ' + haQuanto(t.ultimaExecucao) : 'ainda não rodou'}</small></div><span className="chip marca">{dataHora(t.proximaExecucao!)}</span></div>)}</div>
          )}
        </section>
      </div>

      {d.ranking && (
        <div className="dupla" style={{ marginBottom: 14 }}>
          {([['Destinos nacionais mais baratos', d.ranking.nac], ['Destinos internacionais mais baratos', d.ranking.int]] as [string, Oferta[]][]).map(([t, l]) => (
            <section className="card" key={t}>
              <div className="cab-sec"><h3>{t}</h3><button className="btn peq leve" type="button" onClick={() => ir('explorador')}>Explorar</button></div>
              <p className="muted" style={{ fontSize: 13, margin: '-4px 0 6px' }}>Última exploração, {dataHora(d.ranking!.quando)}</p>
              <ol className="rank">{l.map((o) => <li key={o.chave}><span>{o.destinoNome}<small> · {brCurta(o.ida)}{o.volta ? '–' + brCurta(o.volta) : ''}</small></span><b className="num">{reais(o.precoPorPessoa)}</b></li>)}</ol>
            </section>
          ))}
        </div>
      )}

      <div className="dupla" style={{ marginBottom: 14 }}>
        <section className="card">
          <div className="cab-sec"><h3>Evolução dos preços</h3><button className="btn peq leve" type="button" onClick={() => ir('historico')}>Histórico</button></div>
          {!d.evolucao ? <Vazio icone="grafico">Sem histórico ainda.</Vazio> : <>
            <p style={{ margin: '0 0 8px', fontSize: 14 }}><b>{d.evolucao.titulo}</b> <span className="muted">· {d.evolucao.sub}</span></p>
            <GraficoLinha pontos={serie(d.evolucao.pontos).map((p) => ({ rotulo: brCurta(p.registradoEm.slice(0, 10)), valor: p.precoPorPessoa }))} altura={180} />
          </>}
        </section>
        <section className="card">
          <div className="cab-sec"><h3>Integrações e custos do mês</h3><button className="btn peq leve" type="button" onClick={() => ir('integracoes')}>Detalhes</button></div>
          <div className="lista">
            <Status demo={demo} n="Travelpayouts (preços por período)" ok={d.status.travelpayouts} />
            <Status demo={demo} n="Google Flights (tempo real)" ok={d.status.googleFlights} extra={`${d.status.saldoTempoReal} consultas restantes`} />
            <Status demo={demo} n="WhatsApp (Meta)" ok={d.status.whatsapp} />
          </div>
          <p style={{ fontSize: 14, marginBottom: 0 }}>{consultas} consultas às fontes neste mês · custo estimado {reais(custo, true)}</p>
        </section>
      </div>

      <div className="dupla">
        <section className="card">
          <h3>Atividades recentes</h3>
          {!d.atividades.length ? <Vazio>Nada ainda.</Vazio> : <div className="lista">{d.atividades.map((a) => <div className="item" key={a.id}><div className="txt"><b style={{ fontWeight: 500 }}>{a.detalhe}</b><small>{haQuanto(a.criado_em)}</small></div></div>)}</div>}
        </section>
        <section className="card">
          <h3>Fases do projeto</h3>
          <div className="lista">{FASES.map((f) => <div className="item" key={f.n}><div className="txt"><b style={{ fontWeight: 500 }}>Fase {f.n} · {f.nome}</b></div><span className={'chip ' + (f.situacao === 'pronta' ? 'ok' : 'atencao')}>{f.situacao === 'pronta' ? 'Pronta' : 'Em validação'}</span></div>)}</div>
        </section>
      </div>
    </>
  );
}

function Kpi({ icone, rot, v, sub }: { icone: string; rot: string; v: string; sub: string }) {
  return <div className="kpi"><div className="rot"><Icone nome={icone} tam={18} />{rot}</div><strong className="num">{v}</strong><small>{sub}</small></div>;
}

function Status({ n, ok, extra, demo }: { n: string; ok: boolean; extra?: string; demo: boolean }) {
  if (demo) return <div className="item"><div className="txt"><b style={{ fontWeight: 500 }}>{n}</b>{extra && <small>{extra}</small>}</div><span className="chip destaque">Simulada</span></div>;
  return <div className="item"><div className="txt"><b style={{ fontWeight: 500 }}>{n}</b>{extra && <small>{extra}</small>}</div><span className={'chip ' + (ok ? 'ok' : 'atencao')}>{ok ? 'Ligada' : 'Falta a chave'}</span></div>;
}

const PAINEL_CSS = `
.cab-sec{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.cab-sec h3{margin:0}
.rank{margin:0;padding-left:22px;display:grid;gap:6px}
.rank li{padding-left:4px}
.rank li>span{display:inline}
.rank li{display:list-item}
.rank li b{float:right}
.rank small{color:var(--muted)}
`;
