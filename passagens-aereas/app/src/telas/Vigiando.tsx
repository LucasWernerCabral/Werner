// Aba Vigiando: cada vigilância num cartão, com o melhor preço da última conferência e os avisos.
import { useEffect, useState } from 'react';
import { reais } from '../componentes';
import { useApp } from '../contexto';
import type { Alerta, Oferta, Tarefa } from '../dados/motor';
import type { Repositorio } from '../dados/tipos';
import { Confirmar, Icone, Vazio, dataHora, haQuanto, mensagem } from '../ui';
import { NOME_FREQ } from './Tarefas';

/** Melhor oferta da última pesquisa feita por uma vigilância. */
export async function melhorOfertaDaTarefa(repo: Repositorio, tarefaId: string): Promise<Oferta | null> {
  const ult = (await repo.pesquisasRecentes(200)).find((p) => p.tarefaId === tarefaId);
  if (!ult) return null;
  const r = await repo.resultadoDaPesquisa(ult.id);
  return r?.ofertas.slice().sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0] ?? null;
}
export async function melhorPrecoDaTarefa(repo: Repositorio, tarefaId: string): Promise<number | null> {
  return (await melhorOfertaDaTarefa(repo, tarefaId))?.precoPorPessoa ?? null;
}

interface Cartao { t: Tarefa; melhor: Oferta | null; avisos: Alerta[] }

export function Vigiando() {
  const { repo, versao, avisar, atualizar, ir } = useApp();
  const [cartoes, setCartoes] = useState<Cartao[] | null>(null);
  const [rodando, setRodando] = useState('');
  const [excluir, setExcluir] = useState<Tarefa | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [ts, al] = await Promise.all([repo.tarefas(), repo.alertas(200)]);
      const lista = await Promise.all(ts.filter((t) => t.status !== 'encerrada').map(async (t) => ({
        t, melhor: await melhorOfertaDaTarefa(repo, t.id), avisos: al.filter((a) => a.tarefaId === t.id).slice(0, 3),
      })));
      if (vivo) setCartoes(lista);
    })();
    return () => { vivo = false; };
  }, [repo, versao]);

  async function conferirAgora(t: Tarefa) {
    setRodando(t.id);
    try {
      const r = await repo.executarTarefa(t.id);
      avisar(r.status === 'erro' ? `Não deu certo: ${r.erro}` : r.alertas ? `Achei ${r.alertas} ${r.alertas === 1 ? 'oportunidade' : 'oportunidades'}!` : 'Conferido. Nenhuma queda de preço por enquanto.');
      atualizar();
    } catch (e) { avisar(mensagem(e)); }
    setRodando('');
  }
  async function pausar(t: Tarefa) {
    try { await repo.salvarTarefa({ ...t, status: t.status === 'ativa' ? 'pausada' : 'ativa' }); atualizar(); } catch (e) { avisar(mensagem(e)); }
  }

  return (
    <>
      <style>{CSS_VIGIANDO}</style>
      <div className="cab">
        <div><h1>Vigiando</h1><p>Eu confiro esses preços todo dia e aviso vocês no WhatsApp quando baixarem.</p></div>
        <div className="acoes"><button className="btn pri" type="button" onClick={() => ir('buscar')}><Icone nome="mais" />Vigiar outra viagem</button></div>
      </div>

      {!cartoes ? <p className="muted">Carregando…</p> : !cartoes.length ? (
        <section className="card"><Vazio icone="sino">Ainda não estou vigiando nada.<br />Faça uma busca e toque em <b>Me avise se baixar</b>.<br />
          <button className="btn pri" type="button" style={{ marginTop: 14 }} onClick={() => ir('buscar')}><Icone nome="busca" />Fazer uma busca</button></Vazio></section>
      ) : (
        <div className="vigias">
          {cartoes.map(({ t, melhor, avisos }) => (
            <article key={t.id} className={'card vigia' + (t.status === 'pausada' ? ' pausada' : '')}>
              <div className="vg-topo">
                <div style={{ minWidth: 0 }}>
                  <h2>{t.nome}</h2>
                  <small className="muted">{t.status === 'pausada' ? 'Pausada' : NOME_FREQ[t.frequencia]}{t.ultimaExecucao ? ` · conferido ${haQuanto(t.ultimaExecucao)}` : ''}</small>
                </div>
                <span className={'chip ' + (t.status === 'ativa' ? 'ok' : 'atencao')}>{t.status === 'ativa' ? 'Vigiando' : 'Pausada'}</span>
              </div>
              {melhor ? (
                <a className="vg-preco" href={melhor.link} target="_blank" rel="noopener">
                  <span><small>Melhor preço agora</small><b className="num">{reais(melhor.precoPorPessoa)}</b><small>por pessoa · {melhor.destinoNome}</small></span>
                  <Icone nome="externo" />
                </a>
              ) : <p className="muted vg-vazio">{t.ultimaExecucao ? 'Nenhum preço na última conferência.' : 'Ainda não conferi. Toque em "Conferir agora".'}</p>}
              {avisos.length > 0 && (
                <ul className="vg-avisos">{avisos.map((a) => <li key={a.id}><Icone nome="sino" tam={14} />{a.titulo}: <b>{reais(a.oferta.precoPorPessoa)}</b> <span className="muted">· {dataHora(a.criadoEm)}</span></li>)}</ul>
              )}
              <div className="vg-acoes">
                <button className="btn peq" type="button" disabled={rodando === t.id} onClick={() => conferirAgora(t)}><Icone nome="play" tam={16} />{rodando === t.id ? 'Conferindo…' : 'Conferir agora'}</button>
                <button className="btn peq leve" type="button" onClick={() => pausar(t)}><Icone nome={t.status === 'ativa' ? 'pausa' : 'ok'} tam={16} />{t.status === 'ativa' ? 'Pausar' : 'Retomar'}</button>
                <button className="btn peq leve" type="button" onClick={() => ir('tarefas', { tipo: 'tarefa', tarefa: t })}><Icone nome="editar" tam={16} />Ajustar</button>
                <button className="btn peq leve" type="button" aria-label={`Parar de vigiar ${t.nome}`} onClick={() => setExcluir(t)} style={{ color: 'var(--danger)' }}><Icone nome="lixeira" tam={16} /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="atalhos-vg">
        <button type="button" onClick={() => ir('alertas')}><Icone nome="sino" />Todos os avisos</button>
        <button type="button" onClick={() => ir('historico')}><Icone nome="grafico" />Histórico de preços</button>
        <button type="button" onClick={() => ir('tarefas')}><Icone nome="relogio" />Ajustes avançados</button>
      </div>

      {excluir && <Confirmar titulo="Parar de vigiar?" texto={`"${excluir.nome}" deixa de ser conferido. O histórico de preços continua guardado.`} botao="Parar de vigiar" perigo
        aoConfirmar={async () => { await repo.excluirTarefa(excluir.id); atualizar(); avisar('Pronto, parei de vigiar.'); }} aoFechar={() => setExcluir(null)} />}
    </>
  );
}

const CSS_VIGIANDO = `
.vigias{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))}
.vigia{display:grid;gap:12px;align-content:start}
.vigia.pausada{opacity:.75}
.vg-topo{display:flex;gap:10px;align-items:flex-start;justify-content:space-between}
.vg-topo h2{margin:0 0 2px;font-size:17px;line-height:1.3}
.vg-topo small{font-size:13.5px}
.vg-preco{display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--tint);border-radius:14px;padding:12px 14px;text-decoration:none;color:inherit}
.vg-preco span{display:grid}
.vg-preco b{font:700 26px/1.15 var(--hf);color:var(--brand-ink)}
.vg-preco small{font-size:13px;color:var(--ink2)}
.vg-vazio{margin:0;font-size:14px}
.vg-avisos{list-style:none;margin:0;padding:0;display:grid;gap:4px;font-size:14px}
.vg-avisos li{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.vg-acoes{display:flex;flex-wrap:wrap;gap:6px}
.atalhos-vg{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}
.atalhos-vg button{display:flex;align-items:center;gap:8px;min-height:46px;padding:0 16px;border-radius:14px;border:1.5px solid var(--line);background:var(--card);font-weight:600;cursor:pointer}
`;
