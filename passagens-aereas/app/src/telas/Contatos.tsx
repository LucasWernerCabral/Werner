import { useState, type FormEvent } from 'react';
import { useApp } from '../contexto';
import { formatarTelefone, normalizarTelefone, separarTelefone } from '../dados/telefone';
import type { Contato } from '../dados/tipos';
import { Cabecalho, Chave, Confirmar, Icone, Janela, Vazio, data, iniciais, mensagem, useCarregar } from '../ui';

function hoje(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function Contatos() {
  const { repo, versao, atualizar, avisar } = useApp();
  const { dados, erro } = useCarregar(() => repo.contatos(), [repo, versao]);
  const [testando, setTestando] = useState('');
  const [editando, setEditando] = useState<Contato | 'novo' | null>(null);
  const [excluindo, setExcluindo] = useState<Contato | null>(null);

  const pendentes = dados?.filter((c) => c.ativo && (!c.consentimento_em || !c.telefone)).length ?? 0;

  async function alternar(c: Contato, ativo: boolean) {
    if (!c.telefone) { setEditando(c); return; }
    try {
      await repo.salvarContato({ ...c, ativo });
      avisar(ativo ? 'Contato reativado.' : 'Contato desativado.');
      atualizar();
    } catch (e) { avisar(mensagem(e)); }
  }

  async function testar(c: Contato) {
    setTestando(c.id);
    try { avisar(await repo.enviarTeste(c.id)); atualizar(); } catch (e) { avisar(mensagem(e)); }
    setTestando('');
  }

  return (
    <>
      <Cabecalho titulo="Contatos" texto="Quem recebe os alertas e relatórios, por e-mail e/ou WhatsApp (os canais ficam em Configurações). Cada tarefa escolhe os seus destinatários. Só recebe quem estiver ativo e com o consentimento registrado.">
        <button className="btn pri" type="button" onClick={() => setEditando('novo')}><Icone nome="mais" />Novo contato</button>
      </Cabecalho>

      {pendentes > 0 && (
        <div className="aviso"><Icone nome="alerta" />
          <span>{pendentes === 1 ? '1 contato ativo está' : `${pendentes} contatos ativos estão`} sem consentimento registrado{dados?.some((c) => !c.telefone) ? ' ou sem o número completo' : ''}. Sem consentimento, a plataforma não envia mensagens para a pessoa (item 13.1).</span>
        </div>
      )}
      {erro && <div className="aviso"><Icone nome="alerta" />{erro}</div>}

      <section className="card">
        {!dados ? <Vazio>Carregando…</Vazio> : dados.length === 0 ? (
          <Vazio icone="whatsapp">Nenhum contato ainda. Toque em “Novo contato” para incluir.</Vazio>
        ) : (
          <div className="lista">
            {dados.map((c) => (
              <div className="item" key={c.id} style={{ alignItems: 'flex-start' }}>
                <div className="av">{iniciais(c.nome)}</div>
                <div className="txt">
                  <b>{c.nome}</b>
                  <small className="num">{c.telefone ? formatarTelefone(c.telefone) : `${c.telefone_oculto ?? 'Número não informado'} · número completo só na versão privada`}</small>
                  <small className="muted">{c.email || c.email_oculto || 'Sem e-mail: não recebe alertas por e-mail'}</small>
                  <div className="chips">
                    <span className={'chip ' + (c.ativo ? 'ok' : '')}>{c.ativo ? 'Ativo' : 'Inativo'}</span>
                    {c.consentimento_em
                      ? <span className="chip marca">Consentimento em {data(c.consentimento_em)}</span>
                      : <span className="chip atencao">Consentimento pendente</span>}
                    <span className="chip">WhatsApp das {c.envio_inicio} às {c.envio_fim}</span>
                  </div>
                </div>
                {(
                  <div className="acoes-item">
                    <button className="btn leve" type="button" title="Enviar mensagem de teste" aria-label={'Enviar teste para ' + c.nome} disabled={testando === c.id || (!c.telefone && !c.email)} onClick={() => testar(c)}><Icone nome="carta" /></button>
                    <Chave ligada={c.ativo} rotulo={(c.ativo ? 'Desativar ' : 'Ativar ') + c.nome} aoMudar={(v) => alternar(c, v)} />
                    <button className="btn leve" type="button" aria-label={'Editar ' + c.nome} onClick={() => setEditando(c)}><Icone nome="editar" /></button>
                    <button className="btn leve" type="button" aria-label={'Excluir ' + c.nome} onClick={() => setExcluindo(c)} style={{ color: 'var(--danger)' }}><Icone nome="lixeira" /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {editando && <FormContato contato={editando === 'novo' ? null : editando} aoFechar={() => setEditando(null)} />}
      {excluindo && (
        <Confirmar
          titulo="Excluir contato?" texto={`${excluindo.nome} deixa de receber mensagens. Para só pausar, use o botão de ativo.`}
          botao="Excluir" perigo aoFechar={() => setExcluindo(null)}
          aoConfirmar={async () => { await repo.excluirContato(excluindo.id); avisar('Contato excluído.'); atualizar(); }}
        />
      )}
    </>
  );
}

function FormContato({ contato, aoFechar }: { contato: Contato | null; aoFechar: () => void }) {
  const { repo, atualizar, avisar } = useApp();
  const tel = separarTelefone(contato?.telefone ?? '');
  const [nome, setNome] = useState(contato?.nome ?? '');
  const [email, setEmail] = useState(contato?.email ?? '');
  const [codigo, setCodigo] = useState(tel.codigo);
  const [numero, setNumero] = useState(tel.numero);
  const [inicio, setInicio] = useState(contato?.envio_inicio ?? '08:00');
  const [fim, setFim] = useState(contato?.envio_fim ?? '22:00');
  const [ativo, setAtivo] = useState(contato?.ativo ?? true);
  const [aceitou, setAceitou] = useState(!!contato?.consentimento_em);
  const [quando, setQuando] = useState(contato?.consentimento_em ? contato.consentimento_em.slice(0, 10) : hoje());
  const [obs, setObs] = useState(contato?.consentimento_obs ?? '');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setErro('');
    const t = normalizarTelefone(codigo, numero);
    if (!nome.trim()) { setErro('Informe o nome.'); return; }
    if (!t.ok) { setErro(t.erro ?? 'Número inválido.'); return; }
    if (inicio >= fim) { setErro('O horário final precisa ser depois do inicial.'); return; }
    const mail = email.trim().toLowerCase();
    if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { setErro('Confira o e-mail: ele precisa ter o formato nome@provedor.com.'); return; }
    setOcupado(true);
    try {
      await repo.salvarContato({
        id: contato?.id, nome, telefone: t.e164, email: mail, ativo,
        envio_inicio: inicio, envio_fim: fim,
        consentimento_em: aceitou ? (contato?.consentimento_em && contato.consentimento_em.slice(0, 10) === quando ? contato.consentimento_em : new Date(quando + 'T12:00:00').toISOString()) : null,
        consentimento_obs: aceitou ? obs.trim() : '',
      });
      avisar(contato ? 'Contato salvo.' : 'Contato incluído.');
      atualizar();
      aoFechar();
    } catch (e) { setErro(mensagem(e)); setOcupado(false); }
  }

  return (
    <Janela titulo={contato ? 'Editar contato' : 'Novo contato'} texto="E-mail para os alertas e número de WhatsApp com DDD. Para outro país, troque o código (ex.: 351 Portugal)." aoFechar={aoFechar}>
      <form onSubmit={salvar}>
        <label className="campo"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} required /></label>
        <label className="campo"><span>E-mail</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} inputMode="email" autoComplete="off" placeholder={contato?.email_oculto ?? 'nome@gmail.com'} /></label>
        <div className="linha" style={{ gridTemplateColumns: 'minmax(0,90px) minmax(0,1fr)' }}>
          <label className="campo"><span>País</span><input value={codigo} onChange={(e) => setCodigo(e.target.value)} inputMode="numeric" aria-label="Código do país" placeholder="55" /></label>
          <label className="campo"><span>WhatsApp</span><input value={numero} onChange={(e) => setNumero(e.target.value)} inputMode="tel" placeholder="82 99999-0000" required /></label>
        </div>
        <div className="linha">
          <label className="campo"><span>WhatsApp a partir de</span><input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} required /></label>
          <label className="campo"><span>Até</span><input type="time" value={fim} onChange={(e) => setFim(e.target.value)} required /></label>
        </div>
        <label className="marcar">
          <input type="checkbox" checked={aceitou} onChange={(e) => setAceitou(e.target.checked)} />
          <span><b>A pessoa aceitou receber mensagens</b><small>Registro de consentimento exigido no item 13.1 e pela LGPD.</small></span>
        </label>
        {aceitou && (
          <div className="linha">
            <label className="campo"><span>Data do aceite</span><input type="date" value={quando} max={hoje()} onChange={(e) => setQuando(e.target.value)} required /></label>
            <label className="campo"><span>Como aceitou</span><input value={obs} onChange={(e) => setObs(e.target.value)} maxLength={300} placeholder="Ex.: respondeu SIM no WhatsApp" /></label>
          </div>
        )}
        <label className="marcar">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          <span><b>Contato ativo</b><small>Desmarque para pausar os envios sem excluir.</small></span>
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
