import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../contexto';
import { NOME_CATEGORIA } from '../dados/sementes';
import type { CategoriaFonte, Fonte, SituacaoFonte } from '../dados/tipos';
import { Cabecalho, Chave, Confirmar, Icone, Janela, Vazio, mensagem, useCarregar } from '../ui';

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
  const { repo, admin, versao, atualizar, avisar } = useApp();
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
      <Cabecalho titulo="Integrações e fontes" texto="Fontes de pesquisa (item 3) e serviços externos (item 22). A lista é dinâmica: inclua, exclua, habilite e desabilite.">
        {admin && <button className="btn pri" type="button" onClick={() => setEditando('nova')}><Icone nome="mais" />Incluir fonte</button>}
      </Cabecalho>
      <div className="aviso info"><Icone nome="info" />
        <span><b>{total}</b> fontes cadastradas · <b>{habilitadas}</b> habilitadas · <b>{conectadas}</b> conectadas. As conexões, limites de uso e custo por consulta entram na Fase 2; habilitar agora só marca que a fonte vai entrar nas pesquisas.</span>
      </div>
      {!admin && <div className="aviso info"><Icone nome="cadeado" />Só o administrador altera as fontes.</div>}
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
      await repo.salvarFonte({ id, nome, categoria, situacao, observacao: obs.trim(), habilitada }, !fonte);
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
