import { useState } from 'react';
import { NOME_ALERTA, textoDoAlerta } from '../../../supabase/functions/_shared/alertas.ts';
import { br } from '../../../supabase/functions/_shared/datas.ts';
import { reais } from '../componentes';
import { useApp } from '../contexto';
import type { Mensagem } from '../dados/motor';
import { Cabecalho, Icone, Janela, Vazio, dataHora, useCarregar } from '../ui';

const STATUS_MSG: Record<Mensagem['status'], [string, string]> = {
  pendente: ['Na fila', 'atencao'], aguardando_horario: ['Aguardando horário permitido', 'atencao'], enviada: ['Enviada', 'marca'],
  entregue: ['Entregue', 'ok'], lida: ['Lida', 'ok'], falhou: ['Falhou', 'erro'], simulada: ['Simulada (demonstração)', 'destaque'],
};

export function Alertas() {
  const { repo, versao, ir } = useApp();
  const [aba, setAba] = useState<'alertas' | 'mensagens'>('alertas');
  const alertas = useCarregar(() => repo.alertas(100), [repo, versao]);
  const mensagens = useCarregar(() => repo.mensagens(100), [repo, versao]);
  const [abrir, setAbrir] = useState<Mensagem | null>(null);
  const [tipo, setTipo] = useState('');

  const listaA = (alertas.dados ?? []).filter((a) => !tipo || a.tipo === tipo);
  const custo = (mensagens.dados ?? []).reduce((s, m) => s + (m.custoEstimado || 0), 0);

  return (
    <>
      <Cabecalho titulo="Central de alertas" texto="As oportunidades que as tarefas encontraram e cada mensagem de WhatsApp gerada, com a situação do envio." />
      <div className="abas" role="tablist">
        <button type="button" role="tab" aria-selected={aba === 'alertas'} onClick={() => setAba('alertas')}>Oportunidades ({alertas.dados?.length ?? 0})</button>
        <button type="button" role="tab" aria-selected={aba === 'mensagens'} onClick={() => setAba('mensagens')}>Mensagens ({mensagens.dados?.length ?? 0})</button>
      </div>

      {aba === 'alertas' && (
        <>
          <div className="filtros">
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de alerta"><option value="">Todos os tipos</option>{Object.entries(NOME_ALERTA).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
          </div>
          {!alertas.dados ? <p className="muted">Carregando…</p> : !listaA.length ? <section className="card"><Vazio icone="sino">Nenhuma oportunidade ainda. Elas aparecem quando uma tarefa encontra um preço dentro dos critérios.</Vazio></section> : (
            <section className="card"><div className="lista">
              {listaA.map((a) => (
                <div className="item" key={a.id}>
                  <div className="av" style={{ background: 'var(--accent-tint)', color: 'var(--accent-ink)' }}><Icone nome="sino" /></div>
                  <div className="txt">
                    <b>{a.oferta.origem} → {a.oferta.destinoNome}</b>
                    <small>{a.tarefaNome} · {br(a.oferta.ida)}{a.oferta.volta ? ` a ${br(a.oferta.volta)}` : ''} · {a.oferta.companhia} · {dataHora(a.criadoEm)}</small>
                    <div className="chips">
                      <span className="chip destaque">{NOME_ALERTA[a.tipo]}</span>
                      <span className="chip ok">{reais(a.oferta.precoPorPessoa)} por pessoa</span>
                      {a.precoAnterior ? <span className="chip">antes {reais(a.precoAnterior)}</span> : null}
                      {a.economiaPorPessoa ? <span className="chip ok">−{reais(a.economiaPorPessoa)}{a.percentual ? ` (${a.percentual.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)` : ''}</span> : null}
                      <span className={'chip ' + (a.enviado ? 'marca' : '')}>{a.enviado ? 'Enviado' : 'Não enviado'}</span>
                    </div>
                  </div>
                  <div className="acoes-item">
                    <a className="btn leve" href={a.oferta.link} target="_blank" rel="noopener" title="Comprar" aria-label={`Comprar: ${a.titulo}`}><Icone nome="externo" /></a>
                    <button className="btn leve" type="button" title="Histórico da rota" aria-label="Histórico da rota" onClick={() => ir('historico', { tipo: 'historico', chaveRota: `${a.oferta.origem}-${a.oferta.destino}` })}><Icone nome="grafico" /></button>
                    <button className="btn leve" type="button" title="Ver mensagem" aria-label="Ver mensagem" onClick={() => setAbrir({ id: a.id, alertaId: a.id, tarefaId: a.tarefaId, contatoId: '', contatoNome: '', telefone: '', conteudo: textoDoAlerta(a, new Date(a.criadoEm)), status: 'pendente', erro: '', tentativas: 0, custoEstimado: 0, criadoEm: a.criadoEm })}><Icone nome="whatsapp" /></button>
                  </div>
                </div>
              ))}
            </div></section>
          )}
        </>
      )}

      {aba === 'mensagens' && (
        !mensagens.dados ? <p className="muted">Carregando…</p> : !mensagens.dados.length ? <section className="card"><Vazio icone="whatsapp">Nenhuma mensagem ainda.</Vazio></section> : (
          <>
            <p className="muted" style={{ fontSize: 14 }}>Custo estimado das mensagens listadas: {reais(custo, true)}. Na Meta, mensagens de utilidade para o número de teste não são cobradas.</p>
            <section className="card"><div className="lista">
              {mensagens.dados.map((m) => {
                const [n, c] = STATUS_MSG[m.status];
                return (
                  <button key={m.id} type="button" className="item" style={{ width: '100%', background: 'none', border: 0, borderTop: '1px solid var(--line)', textAlign: 'left', cursor: 'pointer' }} onClick={() => setAbrir(m)}>
                    <div className="av"><Icone nome={m.canal === 'email' ? 'carta' : 'whatsapp'} /></div>
                    <span className="txt">
                      <b>{m.contatoNome || 'Contato'} <span className="muted" style={{ fontWeight: 400 }}>· {m.canal === 'email' ? 'e-mail' : 'WhatsApp'}</span></b>
                      <small>{dataHora(m.criadoEm)} · {m.conteudo.split('\n').slice(0, 3).join(' · ').slice(0, 120)}</small>
                      <span className="chips"><span className={'chip ' + c}>{n}</span>{m.tentativas > 1 && <span className="chip">{m.tentativas} tentativas</span>}{m.erro && <span className="chip erro">{m.erro.slice(0, 60)}</span>}</span>
                    </span>
                  </button>
                );
              })}
            </div></section>
          </>
        )
      )}

      {abrir && (
        <Janela titulo={abrir.contatoNome ? `Mensagem para ${abrir.contatoNome}` : 'Texto do alerta'} aoFechar={() => setAbrir(null)}>
          <pre style={{ whiteSpace: 'pre-wrap', font: 'inherit', fontSize: 14.5, background: 'var(--soft)', borderRadius: 12, padding: 14, margin: 0 }}>{abrir.conteudo}</pre>
          {abrir.contatoNome && <p className="muted" style={{ fontSize: 13.5 }}>Situação: {STATUS_MSG[abrir.status][0]} · tentativas: {abrir.tentativas}{abrir.erro ? ` · erro: ${abrir.erro}` : ''}</p>}
          <div className="botoes">
            <button className="btn" type="button" onClick={async () => { try { await navigator.clipboard.writeText(abrir.conteudo); } catch { /* sem área de transferência */ } }}><Icone nome="copiar" />Copiar</button>
            <button className="btn pri" type="button" onClick={() => setAbrir(null)}>Fechar</button>
          </div>
        </Janela>
      )}
    </>
  );
}
