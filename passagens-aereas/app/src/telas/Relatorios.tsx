import { useEffect, useState } from 'react';
import { NOME_ALERTA } from '../../../supabase/functions/_shared/alertas.ts';
import { estatisticas } from '../../../supabase/functions/_shared/analise.ts';
import { br } from '../../../supabase/functions/_shared/datas.ts';
import { destino } from '../../../supabase/functions/_shared/destinos.ts';
import { baixarOuCopiar, csv, reais, rotuloLocal } from '../componentes';
import { useApp } from '../contexto';
import type { ResultadoPesquisa } from '../dados/motor';
import type { PesquisaResumo } from '../dados/tipos';
import { Cabecalho, Icone, Vazio, dataHora, useCarregar } from '../ui';
import { descreverChave } from './Historico';
import { NOME_FREQ } from './Tarefas';

type Tipo = 'ranking' | 'companhias' | 'historico' | 'alertas' | 'tarefas';
const TIPOS: [Tipo, string][] = [
  ['ranking', 'Ranking completo de destinos'], ['companhias', 'Comparação entre companhias e vendedores'], ['historico', 'Histórico e evolução dos preços'],
  ['alertas', 'Oportunidades e alertas'], ['tarefas', 'Desempenho das tarefas'],
];
type Tabela = { titulo: string; cab: string[]; linhas: (string | number)[][] };

function descreverPesquisa(p: PesquisaResumo): string {
  const x = p.parametros;
  const dest = x.modalidade === 'exploratoria' ? 'qualquer destino' : x.destinos.join(', ');
  return `${dataHora(p.criadoEm)} · ${x.origens.join(', ')} → ${dest} · ${p.total} ofertas`;
}

export function Relatorios() {
  const { repo, versao, avisar } = useApp();
  const pesquisas = useCarregar(() => repo.pesquisasRecentes(20), [repo, versao]);
  const [tipo, setTipo] = useState<Tipo>('ranking');
  const [pid, setPid] = useState('');
  const [tabelas, setTabelas] = useState<Tabela[] | null>(null);

  useEffect(() => { if (!pid && pesquisas.dados?.length) setPid((pesquisas.dados.find((p) => p.parametros.modalidade === 'exploratoria') ?? pesquisas.dados[0]).id); }, [pesquisas.dados, pid]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setTabelas(null);
      const res: ResultadoPesquisa | null = (tipo === 'ranking' || tipo === 'companhias') && pid ? await repo.resultadoDaPesquisa(pid) : null;
      let t: Tabela[] = [];
      if (tipo === 'ranking' && res) {
        const linha = (o: ResultadoPesquisa['ofertas'][number], i: number) => [i + 1, `${o.destinoNome} (${o.destino})`, destino(o.destino)?.uf ?? destino(o.destino)?.paisNome ?? o.pais, o.origem, br(o.ida), o.volta ? br(o.volta) : '', o.companhia, o.escalas, o.precoPorPessoa, o.precoTotal, o.link];
        const cab = ['#', 'Destino', 'Estado/país', 'Saída', 'Ida', 'Volta', 'Companhia', 'Escalas', 'Por pessoa (R$)', 'Total (R$)', 'Link'];
        const ord = [...res.ofertas].sort((a, b) => a.precoPorPessoa - b.precoPorPessoa);
        t = [{ titulo: 'Destinos nacionais', cab, linhas: ord.filter((o) => o.nacional).map(linha) }, { titulo: 'Destinos internacionais', cab, linhas: ord.filter((o) => !o.nacional).map(linha) }];
      } else if (tipo === 'companhias' && res) {
        const grupo = (k: (o: ResultadoPesquisa['ofertas'][number]) => string[]) => {
          const m = new Map<string, number[]>();
          for (const o of res.ofertas) for (const n of k(o)) m.set(n, [...(m.get(n) ?? []), o.precoPorPessoa]);
          return [...m.entries()].map(([n, v]) => [n, v.length, Math.min(...v), Math.round(v.reduce((a, b) => a + b, 0) / v.length)]).sort((a, b) => (a[2] as number) - (b[2] as number));
        };
        const cab = ['Nome', 'Ofertas', 'Menor por pessoa (R$)', 'Média por pessoa (R$)'];
        t = [{ titulo: 'Companhias aéreas', cab, linhas: grupo((o) => [o.companhia]) }, { titulo: 'Vendedores e fontes', cab, linhas: grupo((o) => o.vendedores.map((v) => v.nome)) }];
      } else if (tipo === 'historico') {
        const rotas = await repo.rotasMonitoradas();
        const linhas: (string | number)[][] = [];
        for (const r of rotas) {
          const e = estatisticas(await repo.historico(r.chaveRota));
          linhas.push([`${r.origem} → ${rotuloLocal(r.destino)}`, descreverChave(r.chaveRota), e.n, e.menor ?? '', e.media ?? '', e.maior ?? '', e.ultimo ?? '', e.variacaoSemana ?? '', e.reducaoPct === null ? '' : e.reducaoPct.toFixed(1) + '%']);
        }
        t = [{ titulo: 'Rotas monitoradas', cab: ['Rota', 'Viagem', 'Registros', 'Menor (R$)', 'Média (R$)', 'Maior (R$)', 'Último (R$)', 'Variação na semana (R$)', 'Queda desde o maior'], linhas }];
      } else if (tipo === 'alertas') {
        const al = await repo.alertas(500);
        t = [{ titulo: 'Oportunidades encontradas', cab: ['Quando', 'Tarefa', 'Tipo', 'Rota', 'Ida', 'Volta', 'Por pessoa (R$)', 'Antes (R$)', 'Economia por pessoa (R$)', 'Enviado', 'Link'],
          linhas: al.map((a) => [dataHora(a.criadoEm), a.tarefaNome, NOME_ALERTA[a.tipo], `${a.oferta.origem} → ${a.oferta.destinoNome}`, br(a.oferta.ida), a.oferta.volta ? br(a.oferta.volta) : '', a.oferta.precoPorPessoa, a.precoAnterior ?? '', a.economiaPorPessoa ?? '', a.enviado ? 'sim' : 'não', a.oferta.link]) }];
      } else if (tipo === 'tarefas') {
        const [ts, ex] = await Promise.all([repo.tarefas(), repo.execucoes(null, 1000)]);
        t = [{ titulo: 'Tarefas', cab: ['Tarefa', 'Situação', 'Frequência', 'Execuções', 'Com erro', 'Ofertas vistas', 'Alertas', 'Última execução', 'Próxima'],
          linhas: ts.map((x) => { const e = ex.filter((y) => y.tarefaId === x.id); return [x.nome, x.status, NOME_FREQ[x.frequencia], e.length, e.filter((y) => y.status === 'erro').length, e.reduce((s, y) => s + y.ofertas, 0), e.reduce((s, y) => s + y.alertas, 0), x.ultimaExecucao ? dataHora(x.ultimaExecucao) : '', x.proximaExecucao ? dataHora(x.proximaExecucao) : '']; }) }];
      }
      if (vivo) setTabelas(t);
    })();
    return () => { vivo = false; };
  }, [tipo, pid, repo, versao]);

  const precisaPesquisa = tipo === 'ranking' || tipo === 'companhias';
  const titulo = TIPOS.find((x) => x[0] === tipo)![1];
  const fmt = (v: string | number, c: string) => (typeof v === 'number' && /R\$/.test(c) ? reais(v) : String(v));

  async function planilha() {
    if (!tabelas) return;
    const linhas: (string | number)[][] = [[titulo], [`Gerado em ${dataHora(new Date().toISOString())}`], []];
    for (const t of tabelas) linhas.push([t.titulo], t.cab, ...t.linhas, []);
    avisar(await baixarOuCopiar(`relatorio-${tipo}.csv`, csv(linhas), 'text/csv;charset=utf-8'));
  }
  async function texto() {
    if (!tabelas) return;
    const s = [`*${titulo}*`, ...tabelas.flatMap((t) => [`\n*${t.titulo}*`, ...t.linhas.slice(0, 15).map((l) => l.filter((_v, i) => t.cab[i] !== 'Link').map((v, i) => fmt(v, t.cab[i])).join(' · '))])].join('\n');
    try { await navigator.clipboard.writeText(s); avisar('Resumo copiado: é só colar no WhatsApp.'); } catch { avisar('Não foi possível copiar aqui.'); }
  }
  function imprimir() {
    try { window.print(); } catch { avisar('A impressão não é permitida aqui. Baixe a planilha ou abra o app no navegador.'); }
  }

  return (
    <>
      <style>{`@media print{.lado,.topo,.rodape,.cab,.nao-imprimir,.aviso-sim{display:none!important}.app{display:block}.principal{padding:0}.card{box-shadow:none;border:0}}`}</style>
      <Cabecalho titulo="Relatórios" texto="Escolha o relatório, confira na tela e baixe em planilha (abre no Excel), imprima ou salve em PDF, ou copie um resumo para colar no WhatsApp." />
      <section className="card nao-imprimir" style={{ marginBottom: 14 }}>
        <div className="linha">
          <label className="campo"><span>Relatório</span><select value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>{TIPOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          {precisaPesquisa && <label className="campo"><span>Pesquisa</span>
            <select value={pid} onChange={(e) => setPid(e.target.value)}>{(pesquisas.dados ?? []).map((p) => <option key={p.id} value={p.id}>{descreverPesquisa(p)}</option>)}</select>
          </label>}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button className="btn pri" type="button" onClick={planilha} disabled={!tabelas}><Icone nome="download" />Planilha (Excel)</button>
          <button className="btn" type="button" onClick={imprimir} disabled={!tabelas}><Icone nome="imprimir" />Imprimir ou PDF</button>
          <button className="btn" type="button" onClick={texto} disabled={!tabelas}><Icone nome="whatsapp" />Copiar resumo</button>
        </div>
      </section>
      {precisaPesquisa && pesquisas.dados && !pesquisas.dados.length ? <section className="card"><Vazio icone="documento">Faça uma pesquisa ou exploração primeiro.</Vazio></section>
        : !tabelas ? <p className="muted">Montando…</p> : (
          <section className="card">
            <h2 style={{ marginTop: 0 }}>{titulo}</h2>
            <p className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>Gerado em {dataHora(new Date().toISOString())}. Preços sujeitos a alteração até a conclusão da compra.</p>
            {tabelas.map((t) => (
              <div key={t.titulo} style={{ marginTop: 16 }}>
                <h3 style={{ fontSize: 16 }}>{t.titulo} <span className="muted" style={{ fontWeight: 400 }}>({t.linhas.length})</span></h3>
                {!t.linhas.length ? <p className="muted">Sem dados.</p> : (
                  <div className="rolar"><table className="tabela">
                    <thead><tr>{t.cab.filter((c) => c !== 'Link').map((c) => <th key={c} className={/R\$|Registros|Ofertas|Execuções|Alertas|Escalas|Com erro|^#$/.test(c) ? 'num' : ''}>{c.replace(' (R$)', '')}</th>)}</tr></thead>
                    <tbody>{t.linhas.slice(0, 300).map((l, i) => <tr key={i}>{l.map((v, j) => t.cab[j] === 'Link' ? null : <td key={j} className={typeof v === 'number' ? 'num' : ''}>{fmt(v, t.cab[j])}</td>)}</tr>)}</tbody>
                  </table></div>
                )}
              </div>
            ))}
          </section>
        )}
    </>
  );
}
