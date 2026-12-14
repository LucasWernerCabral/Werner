import { useEffect, useState, type FormEvent } from 'react';
import { NOME_ALERTA } from '../../../supabase/functions/_shared/alertas.ts';
import { br, DIA_SEMANA_CURTO, hojeMaceio, mesesDoPeriodo, somarDias, ultimoDiaDoMes } from '../../../supabase/functions/_shared/datas.ts';
import { CampoAeroporto, reais, rotuloLocal } from '../componentes';
import { useApp } from '../contexto';
import type { Criterios, FonteId, Frequencia, Modalidade, ModoEnvio, Tarefa } from '../dados/motor';
import type { Contato, Execucao, TarefaEntrada } from '../dados/tipos';
import { Cabecalho, Confirmar, Icone, Janela, Vazio, dataHora, haQuanto, mensagem, useCarregar } from '../ui';

export const NOME_FREQ: Record<Frequencia, string> = {
  '1h': 'A cada hora', '3h': 'A cada 3 horas', '6h': 'A cada 6 horas', '12h': 'A cada 12 horas', diaria: 'Todo dia', semanal: 'Toda semana',
  mensal: 'Todo mês', horarios: 'Dias e horários escolhidos', manual: 'Só quando eu mandar',
};
const NOME_MOD: Partial<Record<Modalidade, string>> = {
  exploratoria: 'Qualquer destino (explorador)', tradicional: 'Ida e volta com datas', flexivel: 'Destino com datas flexíveis',
  multiplas_origens: 'Vários aeroportos de saída', multiplos_destinos: 'Vários destinos',
};
const NOME_ENVIO: Record<ModoEnvio, string> = { imediato: 'Alerta na hora', relatorio_diario: 'Resumo diário', ambos: 'Alerta na hora e resumo diário' };

/** Consultas ao Google (SerpApi) que a tarefa gasta: por execução e por mês, aproximadamente. */
export function consumoGoogle(t: Pick<Tarefa, 'parametros' | 'frequencia' | 'horarios' | 'diasSemana'>): { porVez: number; porMes: number } {
  const p = t.parametros;
  let porVez = 1;
  if (p.modalidade === 'exploratoria') {
    const meses = p.periodoInicio && p.periodoFim ? mesesDoPeriodo(p.periodoInicio, p.periodoFim).length : 1;
    const faixa = (d: number) => (d <= 4 ? 1 : d <= 10 ? 2 : 3);
    const duracoes = new Set([faixa(p.duracaoMin ?? 7), faixa(p.duracaoMax ?? p.duracaoMin ?? 7)]).size;
    porVez = Math.min(6, meses * duracoes * (p.escopo === 'ambos' || !p.escopo ? 2 : 1)) * Math.max(1, p.origens.length);
  } else if (p.modalidade === 'flexivel') porVez = 2;
  else if (p.modalidade === 'multiplas_origens') porVez = p.origens.length;
  else if (p.modalidade === 'multiplos_destinos') porVez = p.ida ? p.destinos.length : 2;
  const h = Math.max(1, t.horarios.length), d = Math.max(1, t.diasSemana.length);
  const vezes: Record<Frequencia, number> = { '1h': 720, '3h': 240, '6h': 120, '12h': 60, diaria: 30 * h, semanal: Math.round(4.3 * d * h), mensal: h, horarios: t.diasSemana.length ? Math.round(4.3 * d * h) : 30 * h, manual: 0 };
  return { porVez, porMes: porVez * vezes[t.frequencia] };
}

function rotaDaTarefa(t: Pick<Tarefa, 'parametros'>): string {
  const p = t.parametros;
  const dest = p.modalidade === 'exploratoria' ? (p.escopo === 'nacional' ? 'qualquer destino no Brasil' : p.escopo === 'internacional' ? 'qualquer destino no exterior' : 'qualquer destino') : p.destinos.map((d) => rotuloLocal(d)).join(', ');
  const quando = p.ida ? `${br(p.ida)}${p.volta ? ' a ' + br(p.volta) : ''}` : p.periodoInicio ? `entre ${br(p.periodoInicio)} e ${br(p.periodoFim ?? '')}` : '';
  return `${p.origens.join(', ')} → ${dest} · ${quando}`;
}

export function Tarefas() {
  const { repo, versao, avisar, atualizar, receber } = useApp();
  const tarefas = useCarregar(() => repo.tarefas(), [repo, versao]);
  const contatos = useCarregar(() => repo.contatos(), [repo, versao]);
  const [form, setForm] = useState<Partial<Tarefa> | null>(null);
  const [excluir, setExcluir] = useState<Tarefa | null>(null);
  const [verExec, setVerExec] = useState<Tarefa | null>(null);
  const [rodando, setRodando] = useState('');

  useEffect(() => { const e = receber('tarefa'); if (e) setForm(e.tarefa); }, [receber]);

  async function executar(t: Tarefa) {
    setRodando(t.id);
    try {
      const r = await repo.executarTarefa(t.id);
      avisar(r.status === 'erro' ? `Falhou: ${r.erro}` : `${r.ofertas} ofertas, ${r.alertas} ${r.alertas === 1 ? 'alerta' : 'alertas'}.`);
      atualizar();
    } catch (e) { avisar(mensagem(e)); }
    setRodando('');
  }
  async function salvarStatus(t: Tarefa, status: Tarefa['status']) {
    try { await repo.salvarTarefa({ ...t, status }); atualizar(); avisar(status === 'pausada' ? 'Tarefa pausada.' : 'Tarefa reativada.'); } catch (e) { avisar(mensagem(e)); }
  }

  const lista = tarefas.dados ?? [];
  return (
    <>
      <Cabecalho titulo="Gerenciador de tarefas" texto="Cada tarefa é uma pesquisa que roda sozinha no servidor, mesmo com o app fechado, e avisa no WhatsApp quando aparece uma oportunidade.">
        <button className="btn pri" type="button" onClick={() => setForm({})}><Icone nome="mais" />Nova tarefa</button>
      </Cabecalho>
      {tarefas.erro && <p className="erro-msg">{tarefas.erro}</p>}
      {!tarefas.dados ? <p className="muted">Carregando…</p> : !lista.length ? (
        <section className="card"><Vazio icone="relogio">Nenhuma tarefa ainda. Crie uma ou, na pesquisa e no explorador, toque em “Monitorar”.</Vazio></section>
      ) : (
        <section className="card"><div className="lista">
          {lista.map((t) => (
            <div className="item" key={t.id}>
              <div className="av" style={{ background: t.status === 'ativa' ? 'var(--tint)' : 'var(--soft)', color: t.status === 'ativa' ? 'var(--brand-ink)' : 'var(--muted)' }}><Icone nome="relogio" /></div>
              <div className="txt">
                <b>{t.nome}</b>
                <small>{rotaDaTarefa(t)}</small>
                <div className="chips">
                  <span className={'chip ' + (t.status === 'ativa' ? 'ok' : t.status === 'pausada' ? 'atencao' : '')}>{t.status === 'ativa' ? 'Ativa' : t.status === 'pausada' ? 'Pausada' : 'Encerrada'}</span>
                  <span className="chip">{NOME_FREQ[t.frequencia]}</span>
                  {t.proximaExecucao && <span className="chip marca">Próxima: {dataHora(t.proximaExecucao)}</span>}
                  {t.ultimaExecucao && <span className="chip">Última: {haQuanto(t.ultimaExecucao)}</span>}
                  <span className="chip">{t.destinatarios.length} {t.destinatarios.length === 1 ? 'destinatário' : 'destinatários'}</span>
                </div>
              </div>
              <div className="acoes-item">
                <button className="btn leve" type="button" title="Executar agora" aria-label={`Executar ${t.nome} agora`} disabled={rodando === t.id} onClick={() => executar(t)}><Icone nome="play" /></button>
                {t.status === 'ativa'
                  ? <button className="btn leve" type="button" title="Pausar" aria-label={`Pausar ${t.nome}`} onClick={() => salvarStatus(t, 'pausada')}><Icone nome="pausa" /></button>
                  : <button className="btn leve" type="button" title="Reativar" aria-label={`Reativar ${t.nome}`} onClick={() => salvarStatus(t, 'ativa')}><Icone nome="ok" /></button>}
                <button className="btn leve" type="button" title="Execuções" aria-label={`Execuções de ${t.nome}`} onClick={() => setVerExec(t)}><Icone nome="documento" /></button>
                <button className="btn leve" type="button" title="Editar" aria-label={`Editar ${t.nome}`} onClick={() => setForm(t)}><Icone nome="editar" /></button>
                <button className="btn leve" type="button" title="Duplicar" aria-label={`Duplicar ${t.nome}`} onClick={() => setForm({ ...structuredClone(t), id: undefined, nome: t.nome + ' (cópia)' })}><Icone nome="duplicar" /></button>
                <button className="btn leve" type="button" title="Excluir" aria-label={`Excluir ${t.nome}`} onClick={() => setExcluir(t)}><Icone nome="lixeira" /></button>
              </div>
            </div>
          ))}
        </div></section>
      )}
      {form && <FormTarefa inicial={form} contatos={contatos.dados ?? []} aoFechar={() => setForm(null)} />}
      {verExec && <Execucoes t={verExec} aoFechar={() => setVerExec(null)} />}
      {excluir && <Confirmar titulo="Excluir tarefa?" texto={`“${excluir.nome}” deixa de rodar. O histórico de preços já coletado continua guardado.`} botao="Excluir" perigo
        aoConfirmar={async () => { await repo.excluirTarefa(excluir.id); atualizar(); avisar('Tarefa excluída.'); }} aoFechar={() => setExcluir(null)} />}
    </>
  );
}

function Execucoes({ t, aoFechar }: { t: Tarefa; aoFechar: () => void }) {
  const { repo } = useApp();
  const ex = useCarregar(() => repo.execucoes(t.id, 30), [repo, t.id]);
  return (
    <Janela titulo={`Execuções: ${t.nome}`} aoFechar={aoFechar}>
      {!ex.dados ? <p className="muted">Carregando…</p> : !ex.dados.length ? <p className="muted">Ainda não rodou.</p> : (
        <div className="lista">
          {ex.dados.map((x: Execucao) => (
            <div className="item" key={x.id}>
              <div className="txt"><b>{dataHora(x.inicio)}</b><small>{x.ofertas} ofertas · {x.alertas} alertas · {Object.entries(x.consultas).map(([f, n]) => `${f}: ${n}`).join(', ') || 'sem consultas'}</small>{x.erro && <small style={{ color: 'var(--danger)' }}>{x.erro}</small>}</div>
              <span className={'chip ' + (x.status === 'ok' ? 'ok' : x.status === 'erro' ? 'erro' : 'atencao')}>{x.status === 'ok' ? 'OK' : x.status === 'erro' ? 'Erro' : 'Parcial'}</span>
            </div>
          ))}
        </div>
      )}
      <div className="botoes"><button className="btn" type="button" onClick={aoFechar}>Fechar</button></div>
    </Janela>
  );
}

function FormTarefa({ inicial, contatos, aoFechar }: { inicial: Partial<Tarefa>; contatos: Contato[]; aoFechar: () => void }) {
  const { repo, prefs, atualizar, avisar } = useApp();
  const hoje = hojeMaceio();
  const mes = somarDias(hoje, 25).slice(0, 7);
  const [t, setT] = useState<TarefaEntrada>(() => ({
    nome: '', descricao: '', companhiasPreferidas: [], fontes: [], frequencia: 'diaria', horarios: ['08:00'], diasSemana: [],
    inicio: hoje, fim: null, criterios: { menorPreco: true, quedaPct: 10 }, intervaloMinHoras: 12, modoEnvio: 'imediato',
    destinatarios: contatos.filter((c) => c.ativo && c.consentimento_em).map((c) => c.id), status: 'ativa',
    ...structuredClone(inicial),
    parametros: {
      modalidade: 'exploratoria', origens: [prefs.origem_padrao], destinos: [], adultos: prefs.adultos_padrao, escopo: 'ambos',
      periodoInicio: mes + '-01' < hoje ? somarDias(hoje, 1) : mes + '-01', periodoFim: ultimoDiaDoMes(mes), duracaoMin: 7, duracaoMax: 10,
      ...(inicial.parametros ? structuredClone(inicial.parametros) : {}),
    },
  }) as TarefaEntrada);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const p = t.parametros;
  const setP = (x: Partial<typeof p>) => setT((a) => ({ ...a, parametros: { ...a.parametros, ...x } }));
  const setC = (x: Partial<Criterios>) => setT((a) => ({ ...a, criterios: { ...a.criterios, ...x } }));
  const comDatas = p.modalidade === 'tradicional' || ((p.modalidade === 'multiplas_origens' || p.modalidade === 'multiplos_destinos') && !!p.ida);
  const num = (v: string) => (v === '' ? undefined : Number(v));

  async function salvar(ev: FormEvent) {
    ev.preventDefault(); setErro(''); setOcupado(true);
    try {
      const par = { ...p, destinos: p.modalidade === 'exploratoria' ? [] : p.destinos.filter(Boolean) };
      if (p.modalidade !== 'exploratoria' && !par.destinos.length) throw new Error('Informe o destino.');
      if (comDatas) { delete par.periodoInicio; delete par.periodoFim; } else { delete par.ida; delete par.volta; }
      await repo.salvarTarefa({ ...t, nome: t.nome.trim(), parametros: par });
      atualizar(); avisar(t.id ? 'Tarefa salva.' : 'Tarefa criada.'); aoFechar();
    } catch (e) { setErro(mensagem(e)); setOcupado(false); }
  }

  const criteriosBool: [keyof Criterios, string][] = [['menorPreco', NOME_ALERTA.menor_preco], ['promocao', NOME_ALERTA.promocao], ['novoDestino', NOME_ALERTA.novo_destino], ['vooDireto', NOME_ALERTA.voo_direto], ['aeroportoAlternativo', NOME_ALERTA.aeroporto_alternativo]];
  const FONTES: [FonteId, string][] = [['travelpayouts', 'Travelpayouts (preços por período)'], ['google_flights', 'Google Flights (tempo real)']];

  return (
    <Janela titulo={t.id ? 'Editar tarefa' : 'Nova tarefa'} aoFechar={aoFechar}>
      <form onSubmit={salvar}>
        <label className="campo"><span>Nome</span><input value={t.nome} onChange={(e) => setT({ ...t, nome: e.target.value })} placeholder="Ex.: Férias de janeiro" required /></label>
        <label className="campo"><span>Objetivo (opcional)</span><textarea value={t.descricao} onChange={(e) => setT({ ...t, descricao: e.target.value })} rows={2} /></label>
        <label className="campo"><span>Tipo de pesquisa</span>
          <select value={p.modalidade} onChange={(e) => setP({ modalidade: e.target.value as Modalidade, destinos: e.target.value === 'exploratoria' ? [] : p.destinos.length ? p.destinos : [''] })}>
            {Object.entries(NOME_MOD).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </label>
        <CampoAeroporto rotulo={p.modalidade === 'multiplas_origens' ? 'Aeroporto de saída principal' : 'Origem'} valor={p.origens[0]} aoMudar={(v) => setP({ origens: [v, ...p.origens.slice(1)] })} />
        {p.modalidade === 'multiplas_origens' && <label className="campo"><span>Outros aeroportos de saída (códigos separados por vírgula)</span><input value={p.origens.slice(1).join(', ')} onChange={(e) => setP({ origens: [p.origens[0], ...e.target.value.toUpperCase().split(/[,\s]+/).filter(Boolean)] })} placeholder="REC, AJU, SSA" /></label>}
        {p.modalidade === 'exploratoria' ? (
          <label className="campo"><span>Destinos</span>
            <select value={p.escopo ?? 'ambos'} onChange={(e) => setP({ escopo: e.target.value as typeof p.escopo })}><option value="ambos">Brasil e exterior</option><option value="nacional">Só Brasil</option><option value="internacional">Só exterior</option></select>
          </label>
        ) : p.modalidade === 'multiplos_destinos'
          ? <label className="campo"><span>Destinos (códigos separados por vírgula)</span><input value={p.destinos.join(', ')} onChange={(e) => setP({ destinos: e.target.value.toUpperCase().split(/[,\s]+/).filter(Boolean) })} placeholder="LIS, MAD, BCN" /></label>
          : <CampoAeroporto rotulo="Destino" valor={p.destinos[0] ?? ''} aoMudar={(v) => setP({ destinos: [v] })} />}
        {comDatas ? (
          <div className="linha">
            <label className="campo"><span>Ida</span><input type="date" value={p.ida ?? ''} min={hoje} onChange={(e) => setP({ ida: e.target.value })} required /></label>
            <label className="campo"><span>Volta</span><input type="date" value={p.volta ?? ''} min={p.ida} onChange={(e) => setP({ volta: e.target.value || undefined })} /></label>
          </div>
        ) : (
          <div className="linha">
            <label className="campo"><span>Viajar entre</span><input type="date" value={p.periodoInicio ?? ''} min={hoje} onChange={(e) => setP({ periodoInicio: e.target.value })} required /></label>
            <label className="campo"><span>e</span><input type="date" value={p.periodoFim ?? ''} min={p.periodoInicio} onChange={(e) => setP({ periodoFim: e.target.value })} required /></label>
            <label className="campo"><span>Mín. de dias</span><input type="number" min={1} value={p.duracaoMin ?? ''} onChange={(e) => setP({ duracaoMin: num(e.target.value) })} /></label>
            <label className="campo"><span>Máx. de dias</span><input type="number" min={1} value={p.duracaoMax ?? ''} onChange={(e) => setP({ duracaoMax: num(e.target.value) })} /></label>
          </div>
        )}
        <div className="linha">
          <label className="campo"><span>Adultos</span><input type="number" min={1} max={9} value={p.adultos} onChange={(e) => setP({ adultos: Number(e.target.value) })} /></label>
          <label className="campo"><span>Orçamento por pessoa</span><input type="number" min={0} step={50} value={p.orcamentoPorPessoa ?? ''} placeholder="R$" onChange={(e) => setP({ orcamentoPorPessoa: num(e.target.value) })} /></label>
          <label className="campo"><span>Máx. de escalas</span><select value={p.maxEscalas ?? ''} onChange={(e) => setP({ maxEscalas: num(e.target.value) })}><option value="">Qualquer</option><option value="0">Só direto</option><option value="1">Até 1</option><option value="2">Até 2</option></select></label>
        </div>

        <h3 style={{ margin: '6px 0 10px', fontSize: 16 }}>Quando avisar</h3>
        <div className="linha">
          <label className="campo"><span>Preço por pessoa até</span><input type="number" min={0} step={50} value={t.criterios.precoMax ?? ''} placeholder="R$" onChange={(e) => setC({ precoMax: num(e.target.value) })} /></label>
          {p.modalidade === 'exploratoria' && <>
            <label className="campo"><span>Limite nacional</span><input type="number" min={0} step={50} value={t.criterios.precoMaxNacional ?? ''} placeholder="R$" onChange={(e) => setC({ precoMaxNacional: num(e.target.value) })} /></label>
            <label className="campo"><span>Limite internacional</span><input type="number" min={0} step={50} value={t.criterios.precoMaxInternacional ?? ''} placeholder="R$" onChange={(e) => setC({ precoMaxInternacional: num(e.target.value) })} /></label>
          </>}
          <label className="campo"><span>Queda de pelo menos (%)</span><input type="number" min={0} max={90} value={t.criterios.quedaPct ?? ''} onChange={(e) => setC({ quedaPct: num(e.target.value) })} /></label>
          <label className="campo"><span>Queda de pelo menos (R$)</span><input type="number" min={0} value={t.criterios.quedaReais ?? ''} onChange={(e) => setC({ quedaReais: num(e.target.value) })} /></label>
        </div>
        <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
          {criteriosBool.map(([k, n]) => <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!t.criterios[k]} onChange={(e) => setC({ [k]: e.target.checked })} />{n}</label>)}
        </div>

        <h3 style={{ margin: '6px 0 10px', fontSize: 16 }}>Quando rodar</h3>
        <div className="linha">
          <label className="campo"><span>Frequência</span><select value={t.frequencia} onChange={(e) => setT({ ...t, frequencia: e.target.value as Frequencia })}>{Object.entries(NOME_FREQ).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          {['diaria', 'semanal', 'mensal', 'horarios'].includes(t.frequencia) && <label className="campo"><span>Horários (Maceió)</span><input value={t.horarios.join(', ')} onChange={(e) => setT({ ...t, horarios: e.target.value.split(/[,\s]+/).filter((h) => /^\d{1,2}:\d{2}$/.test(h)).map((h) => h.padStart(5, '0')) })} placeholder="08:00, 20:00" /></label>}
        </div>
        {['semanal', 'horarios'].includes(t.frequencia) && (
          <div className="campo"><span>Dias da semana</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {DIA_SEMANA_CURTO.map((d, i) => { const on = t.diasSemana.includes(i); return <button key={d} type="button" className={'btn peq' + (on ? ' pri' : '')} aria-pressed={on} onClick={() => setT({ ...t, diasSemana: on ? t.diasSemana.filter((x) => x !== i) : [...t.diasSemana, i].sort() })}>{d}</button>; })}
            </div>
          </div>
        )}
        <div className="linha">
          <label className="campo"><span>Começa em</span><input type="date" value={t.inicio ?? ''} onChange={(e) => setT({ ...t, inicio: e.target.value || null })} /></label>
          <label className="campo"><span>Termina em</span><input type="date" value={t.fim ?? ''} onChange={(e) => setT({ ...t, fim: e.target.value || null })} /></label>
        </div>
        <div className="campo"><span>Fontes (nenhuma marcada = todas)</span>
          {FONTES.map(([f, n]) => <label key={f} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={t.fontes.includes(f)} onChange={(e) => setT({ ...t, fontes: e.target.checked ? [...t.fontes, f] : t.fontes.filter((x) => x !== f) })} />{n}</label>)}
        </div>
        <label className="campo"><span>Companhias preferidas (opcional, separadas por vírgula)</span><input value={t.companhiasPreferidas.join(', ')} onChange={(e) => setT({ ...t, companhiasPreferidas: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="LATAM, GOL, Azul" /></label>

        <h3 style={{ margin: '6px 0 10px', fontSize: 16 }}>Para quem enviar</h3>
        {!contatos.length ? <p className="muted" style={{ fontSize: 14 }}>Cadastre os contatos em “Contatos do WhatsApp”.</p> : (
          <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
            {contatos.map((c) => (
              <label key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={t.destinatarios.includes(c.id)} onChange={(e) => setT({ ...t, destinatarios: e.target.checked ? [...t.destinatarios, c.id] : t.destinatarios.filter((x) => x !== c.id) })} />
                {c.nome}{!c.ativo && <span className="chip">inativo</span>}{!c.consentimento_em && <span className="chip atencao">sem consentimento</span>}
              </label>
            ))}
          </div>
        )}
        <div className="linha">
          <label className="campo"><span>Como enviar</span><select value={t.modoEnvio} onChange={(e) => setT({ ...t, modoEnvio: e.target.value as ModoEnvio })}>{Object.entries(NOME_ENVIO).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label className="campo"><span>Intervalo mínimo entre alertas iguais (horas)</span><input type="number" min={0} max={168} value={t.intervaloMinHoras} onChange={(e) => setT({ ...t, intervaloMinHoras: Number(e.target.value) })} /></label>
        </div>
        {(() => { const c = consumoGoogle(t); return c.porMes > 0 && (
          <p style={{ fontSize: 13.5, color: c.porMes > 200 ? 'var(--danger)' : 'var(--muted)' }}>
            Cada execução usa até {c.porVez} {c.porVez === 1 ? 'consulta' : 'consultas'} do Google; nessa frequência, cerca de {c.porMes} por mês. O plano grátis tem 250 por mês, somando tudo{c.porMes > 200 ? ': diminua a frequência' : ''}.
          </p>
        ); })()}
        {t.criterios.precoMax && p.adultos > 1 ? <p className="muted" style={{ fontSize: 13 }}>Preço até {reais(t.criterios.precoMax)} por pessoa = {reais(t.criterios.precoMax * p.adultos)} para {p.adultos} pessoas.</p> : null}
        {erro && <p className="erro-msg">{erro}</p>}
        <div className="botoes">
          <button className="btn" type="button" onClick={aoFechar}>Cancelar</button>
          <button className="btn pri" type="submit" disabled={ocupado}>{t.id ? 'Salvar' : 'Criar tarefa'}</button>
        </div>
      </form>
    </Janela>
  );
}

export { rotaDaTarefa };
