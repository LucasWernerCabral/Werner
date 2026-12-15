import { useMemo, useState, type FormEvent } from 'react';
import { hojeMaceio } from '../../../supabase/functions/_shared/datas.ts';
import { reais } from '../componentes';
import { useApp } from '../contexto';
import { NOME_CATEGORIA } from '../dados/sementes';
import type { CategoriaFonte, Fonte, SituacaoFonte } from '../dados/tipos';
import { Cabecalho, Chave, Confirmar, Icone, Janela, Vazio, haQuanto, mensagem, useCarregar } from '../ui';

const SITUACAO: Record<SituacaoFonte, { nome: string; cls: string }> = {
  nao_configurada: { nome: 'Não configurada', cls: '' },
  em_avaliacao: { nome: 'Em avaliação', cls: 'atencao' },
  conectada: { nome: 'Conectada', cls: 'ok' },
  com_falha: { nome: 'Com falha', cls: 'erro' },
};

const CATEGORIAS = Object.keys(NOME_CATEGORIA) as CategoriaFonte[];

function semAcento(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function Integracoes() {
  const { repo, versao, atualizar, avisar } = useApp();
  const admin = true;
  const { dados, erro } = useCarregar(() => repo.fontes(), [repo, versao]);
  const [filtro, setFiltro] = useState<CategoriaFonte | ''>('');
  const [busca, setBusca] = useState('');
  const [editando, setEditando] = useState<Fonte | 'nova' | null>(null);
  const [excluindo, setExcluindo] = useState<Fonte | null>(null);

  const grupos = useMemo(() => {
    const q = semAcento(busca.trim());
    const lista = (dados ?? []).filter((f) => (!filtro || f.categoria === filtro) && (!q || semAcento(f.nome + ' ' + f.observacao).includes(q)));
    return CATEGORIAS.map((c) => ({ c, fontes: lista.filter((f) => f.categoria === c) })).filter((g) => g.fontes.length);
  }, [dados, filtro, busca]);

  const total = dados?.length ?? 0;
  void admin;
  const habilitadas = dados?.filter((f) => f.habilitada).length ?? 0;
  const conectadas = dados?.filter((f) => f.situacao === 'conectada').length ?? 0;

  async function alternar(f: Fonte, v: boolean) {
    try {
      await repo.salvarFonte({ ...f, habilitada: v }, false);
      avisar(v ? `${f.nome} habilitada.` : `${f.nome} desabilitada.`);
      atualizar();
    } catch (e) { avisar(mensagem(e)); }
  }

  return (
    <>
      <Cabecalho titulo="Integrações e custos" texto="O que está ligado no servidor, quantas consultas foram usadas no mês e quanto custou. Abaixo, a lista de fontes (inclua, exclua, habilite e desabilite).">
        {admin && <button className="btn pri" type="button" onClick={() => setEditando('nova')}><Icone nome="mais" />Incluir fonte</button>}
      </Cabecalho>
      <Servidor />
      <div className="aviso info"><Icone nome="info" />
        <span><b>{total}</b> fontes cadastradas · <b>{habilitadas}</b> habilitadas · <b>{conectadas}</b> conectadas. As pesquisas usam hoje a Travelpayouts (Aviasales) e o Google Flights; as demais fontes ficam cadastradas para quando houver acesso autorizado por API.</span>
      </div>
      {erro && <div className="aviso"><Icone nome="alerta" />{erro}</div>}

      <div className="linha" style={{ marginBottom: 14 }}>
        <label className="campo" style={{ marginBottom: 0 }}><span>Buscar</span><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome da fonte" /></label>
        <label className="campo" style={{ marginBottom: 0 }}><span>Tipo</span>
          <select value={filtro} onChange={(e) => setFiltro(e.target.value as CategoriaFonte | '')}>
            <option value="">Todos</option>
            {CATEGORIAS.map((c) => <option key={c} value={c}>{NOME_CATEGORIA[c]}</option>)}
          </select>
        </label>
      </div>

      {!dados ? <Vazio>Carregando…</Vazio> : grupos.length === 0 ? <section className="card"><Vazio icone="busca">Nenhuma fonte com esse filtro.</Vazio></section> : (
        <div className="grade" style={{ alignItems: 'start' }}>
          {grupos.map((g) => (
            <section className="card" key={g.c}>
              <h2>{NOME_CATEGORIA[g.c]}<span className="chip" style={{ marginLeft: 'auto' }}>{g.fontes.length}</span></h2>
              <div className="lista">
                {g.fontes.map((f) => (
                  <div className="item" key={f.id}>
                    <div className="txt">
                      <b>{f.nome}</b>
                      {f.observacao && <small>{f.observacao}</small>}
                      <div className="chips"><span className={'chip ' + SITUACAO[f.situacao].cls}>{SITUACAO[f.situacao].nome}</span>{f.habilitada && <span className="chip marca">Habilitada</span>}</div>
                    </div>
                    {admin && (
                      <div className="acoes-item">
                        <Chave ligada={f.habilitada} rotulo={(f.habilitada ? 'Desabilitar ' : 'Habilitar ') + f.nome} aoMudar={(v) => alternar(f, v)} />
                        <button className="btn leve" type="button" aria-label={'Editar ' + f.nome} onClick={() => setEditando(f)}><Icone nome="editar" /></button>
                        <button className="btn leve" type="button" aria-label={'Excluir ' + f.nome} onClick={() => setExcluindo(f)} style={{ color: 'var(--danger)' }}><Icone nome="lixeira" /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {editando && <FormFonte fonte={editando === 'nova' ? null : editando} existentes={dados ?? []} aoFechar={() => setEditando(null)} />}
      {excluindo && (
        <Confirmar titulo="Excluir fonte?" texto={`${excluindo.nome} sai da lista de fontes. Para só deixar de usar, desabilite.`} botao="Excluir" perigo
          aoFechar={() => setExcluindo(null)}
          aoConfirmar={async () => { await repo.excluirFonte(excluindo.id); avisar('Fonte excluída.'); atualizar(); }} />
      )}
    </>
  );
}

const SERVICOS: { uso: string; fonte: string; nome: string; chave: 'travelpayouts' | 'googleFlights' | 'whatsapp' | 'email'; para: string; passos: string[] }[] = [
  { uso: 'travelpayouts', fonte: 'travelpayouts', nome: 'Aviasales (Travelpayouts)', chave: 'travelpayouts', para: 'Explorador, calendário e datas flexíveis',
    passos: ['Crie a conta grátis em travelpayouts.com e entre no programa Aviasales.', 'Em Ferramentas › API, copie o token.', 'No Supabase do projeto, em Edge Functions › Secrets, crie TRAVELPAYOUTS_TOKEN com esse valor (e TRAVELPAYOUTS_MARKER, se quiser o código de parceiro nos links).'] },
  { uso: 'google_flights', fonte: 'google-flights', nome: 'Google Flights (SerpApi)', chave: 'googleFlights', para: 'Preço de agora para datas exatas',
    passos: ['Crie a conta grátis em serpapi.com (250 consultas por mês).', 'Copie a “API key” do painel.', 'No Supabase, em Edge Functions › Secrets, crie SERPAPI_KEY com esse valor.'] },
  { uso: 'email', fonte: 'email-gmail', nome: 'E-mail (Gmail do Lucas)', chave: 'email', para: 'Alertas e resumos, sem custo (até 100 e-mails por dia)',
    passos: ['Em script.google.com, crie um projeto com o código do README (seção “Alertas por e-mail”), com os e-mails que podem receber.', 'Implante como “App da Web”, executando como você e com acesso “Qualquer pessoa”, e autorize o envio pelo Gmail.', 'Guarde o endereço da implantação no Supabase: secret EMAIL_URL, ou na tabela segredos com a chave email_url.', 'Cadastre o e-mail de cada pessoa em Contatos e deixe “Por e-mail” ligado em Configurações.'] },
  { uso: 'whatsapp', fonte: 'whatsapp-cloud', nome: 'WhatsApp (API oficial da Meta)', chave: 'whatsapp', para: 'Alertas e resumos (precisa de forma de pagamento na Meta)',
    passos: ['Em developers.facebook.com, crie um app do tipo Empresa e adicione o produto WhatsApp.', 'Em WhatsApp › Configuração da API, inclua os números de Lucas e Amanda como destinatários do número de teste (cada um confirma por código).', 'Crie um usuário do sistema no Gerenciador de Negócios e gere um token permanente com a permissão whatsapp_business_messaging.', 'No Supabase, em Edge Functions › Secrets, crie WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID (o “ID do número de telefone”).', 'Opcional: aprove o modelo alerta_passagem (o texto está no guia) e crie WHATSAPP_MODELO=alerta_passagem para receber alertas mesmo sem conversa aberta nas últimas 24 h.'] },
];

function Servidor() {
  const { repo, versao } = useApp();
  const st = useCarregar(() => repo.statusServidor(), [repo, versao]);
  const uso = useCarregar(() => repo.uso(), [repo, versao]);
  const conf = useCarregar(() => repo.configuracoes(), [repo, versao]);
  const fontes = useCarregar(() => repo.fontes(), [repo, versao]);
  const [aberto, setAberto] = useState('');
  const mes = hojeMaceio().slice(0, 7);
  const demo = repo.modo === 'demo';
  const doMes = (uso.dados ?? []).filter((u) => u.mes === mes);
  const total = doMes.reduce((s, u) => s + u.custoEstimado, 0);
  return (
    <section className="card" style={{ marginBottom: 14 }}>
      <h2><Icone nome="tomada" />Servidor e consumo do mês</h2>
      {st.erro && <p className="erro-msg">{st.erro}</p>}
      {demo && <div className="aviso info"><Icone nome="info" />Na demonstração os preços vêm de um simulador: {doMes.reduce((s, u) => s + u.consultas, 0)} consultas simuladas neste mês.</div>}
      <div className="lista">
        {SERVICOS.map((sv) => {
          const u = doMes.find((x) => x.fonte === sv.uso);
          const ligado = !!st.dados?.[sv.chave];
          const canalDesligado = (sv.chave === 'whatsapp' && conf.dados?.canal_whatsapp === false) || (sv.chave === 'email' && conf.dados?.canal_email === false);
          const limite = sv.chave === 'googleFlights' ? conf.dados?.limite_tempo_real_mes : sv.chave === 'whatsapp' ? conf.dados?.limite_mensagens_mes : fontes.dados?.find((f) => f.id === sv.fonte)?.limite_mensal;
          return (
            <div className="item" key={sv.uso} style={{ flexWrap: 'wrap' }}>
              <div className="txt">
                <b>{sv.nome}</b>
                <small>{sv.para}</small>
                <div className="chips">
                  <span className={'chip ' + (demo ? 'destaque' : canalDesligado ? '' : ligado ? 'ok' : 'atencao')}>{demo ? 'Simulada' : canalDesligado ? 'Desligada em Configurações' : ligado ? 'Ligada' : sv.chave === 'email' ? 'Falta o programa do Google' : 'Falta a chave'}</span>
                  <span className="chip">{u?.consultas ?? 0}{limite ? ` de ${limite}` : ''} {sv.chave === 'whatsapp' || sv.chave === 'email' ? 'envios' : 'consultas'} no mês</span>
                  {u?.erros ? <span className="chip erro">{u.erros} com erro</span> : null}
                  {u?.tempoMedioMs ? <span className="chip">{u.tempoMedioMs} ms em média</span> : null}
                  {u?.ultimaConsulta && <span className="chip">última {haQuanto(u.ultimaConsulta)}</span>}
                  {sv.chave === 'googleFlights' && st.dados && <span className="chip marca">{st.dados.saldoTempoReal} restantes</span>}
                  {sv.chave === 'whatsapp' && st.dados?.modelo && <span className="chip">modelo {st.dados.modelo}</span>}
                </div>
              </div>
              {!demo && !ligado && <button className="btn peq" type="button" aria-expanded={aberto === sv.uso} onClick={() => setAberto(aberto === sv.uso ? '' : sv.uso)}>Como ligar</button>}
              {aberto === sv.uso && <ol style={{ width: '100%', margin: '4px 0 0', paddingLeft: 20, fontSize: 14, color: 'var(--ink2)' }}>{sv.passos.map((p) => <li key={p} style={{ marginBottom: 4 }}>{p}</li>)}</ol>}
            </div>
          );
        })}
      </div>
      <p style={{ fontSize: 14, marginBottom: 0 }}>Custo estimado no mês: <b>{reais(total, true)}</b>. O WhatsApp só entrega com forma de pagamento na Meta; os outros serviços estão em planos gratuitos; o Supabase também (projetos gratuitos podem ser pausados depois de uma semana sem uso; se acontecer, basta reativar no painel). Os limites do mês ficam em Configurações.</p>
      <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>As chaves ficam guardadas só no servidor (Supabase), nunca no app nem no GitHub.</p>
    </section>
  );
}

function slug(s: string) {
  return semAcento(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

function FormFonte({ fonte, existentes, aoFechar }: { fonte: Fonte | null; existentes: Fonte[]; aoFechar: () => void }) {
  const { repo, atualizar, avisar } = useApp();
  const [nome, setNome] = useState(fonte?.nome ?? '');
  const [categoria, setCategoria] = useState<CategoriaFonte>(fonte?.categoria ?? 'comparador');
  const [situacao, setSituacao] = useState<SituacaoFonte>(fonte?.situacao ?? 'nao_configurada');
  const [obs, setObs] = useState(fonte?.observacao ?? '');
  const [habilitada, setHabilitada] = useState(fonte?.habilitada ?? false);
  const [limite, setLimite] = useState(fonte?.limite_mensal ? String(fonte.limite_mensal) : '');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setErro('');
    let id = fonte?.id ?? slug(nome);
    if (!fonte) {
      if (id.length < 2) { setErro('Use um nome com pelo menos 2 letras.'); return; }
      const base = id;
      for (let i = 2; existentes.some((f) => f.id === id); i++) id = `${base.slice(0, 37)}-${i}`;
    }
    setOcupado(true);
    try {
      await repo.salvarFonte({ id, nome, categoria, situacao, observacao: obs.trim(), habilitada, limite_mensal: limite ? Number(limite) : null }, !fonte);
      avisar(fonte ? 'Fonte salva.' : 'Fonte incluída.');
      atualizar();
      aoFechar();
    } catch (e) { setErro(mensagem(e)); setOcupado(false); }
  }

  return (
    <Janela titulo={fonte ? 'Editar fonte' : 'Incluir fonte'} aoFechar={aoFechar}>
      <form onSubmit={salvar}>
        <label className="campo"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} required /></label>
        <div className="linha">
          <label className="campo"><span>Tipo</span>
            <select value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaFonte)}>
              {CATEGORIAS.map((c) => <option key={c} value={c}>{NOME_CATEGORIA[c]}</option>)}
            </select>
          </label>
          <label className="campo"><span>Situação</span>
            <select value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoFonte)}>
              {(Object.keys(SITUACAO) as SituacaoFonte[]).map((s) => <option key={s} value={s}>{SITUACAO[s].nome}</option>)}
            </select>
          </label>
        </div>
        <label className="campo"><span>Limite de consultas por mês (opcional)</span><input type="number" min={0} value={limite} onChange={(e) => setLimite(e.target.value)} /></label>
        <label className="campo"><span>Observação</span><textarea value={obs} onChange={(e) => setObs(e.target.value)} maxLength={300} placeholder="Ex.: acesso por API oficial; contrato em análise" /></label>
        <label className="marcar">
          <input type="checkbox" checked={habilitada} onChange={(e) => setHabilitada(e.target.checked)} />
          <span><b>Habilitada</b><small>Entra nas pesquisas quando estiver conectada.</small></span>
        </label>
        {erro && <p className="erro-msg">{erro}</p>}
        <div className="botoes">
          <button className="btn" type="button" onClick={aoFechar}>Cancelar</button>
          <button className="btn pri" type="submit" disabled={ocupado}>Salvar</button>
        </div>
      </form>
    </Janela>
  );
}
