import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../contexto';
import { br } from '../../../supabase/functions/_shared/datas.ts';
import { reais } from '../componentes';
import type { Oferta } from '../dados/motor';
import type { Configuracoes as Config, Favorito, Moeda, Preferencias } from '../dados/tipos';
import { Cabecalho, Confirmar, Icone, Janela, Vazio, dataHora, haQuanto, mensagem, useCarregar } from '../ui';

const AEROPORTOS = [
  ['MCZ', 'Maceió'], ['REC', 'Recife'], ['AJU', 'Aracaju'], ['SSA', 'Salvador'], ['JPA', 'João Pessoa'],
] as const;
const MOEDAS: [Moeda, string][] = [['BRL', 'Real (R$)'], ['USD', 'Dólar americano (US$)'], ['EUR', 'Euro (€)'], ['GBP', 'Libra esterlina (£)']];

export function Configuracoes() {
  const { repo, eu, versao } = useApp();
  return (
    <>
      <Cabecalho titulo="Configurações" texto="Conta, preferências, limites do mês, favoritos e viagens planejadas, moedas e registro de atividades." />
      <div className="dupla">
        <div className="pilha" style={{ alignContent: 'start' }}>
          <Favoritos />
          <PreferenciasPesquisa />
          <Limites />
          <Moedas />
        </div>
        <div className="pilha" style={{ alignContent: 'start' }}>
          <MinhaConta />
          {repo.modo === 'demo' ? <DadosDemo /> : (
            <section className="card"><h2><Icone nome="cadeado" />Dados e segurança</h2>
              <p className="muted" style={{ margin: 0 }}>Os dados ficam no banco do Supabase. Só os e-mails autorizados (Lucas e Amanda) entram, e os dois veem e alteram tudo. As chaves das integrações ficam só no servidor. Os números de WhatsApp não vão para o GitHub (LGPD).</p></section>
          )}
          <Registro key={versao} />
          <section className="card">
            <h2><Icone nome="info" />Sobre</h2>
            <div className="lista">
              <div className="item"><div className="txt"><b>Versão</b><small>Fases 1 a 7 · modo {repo.modo === 'demo' ? 'demonstração (preços simulados)' : 'Supabase'}</small></div></div>
              <div className="item"><div className="txt"><b>Conta</b><small>{eu.email}</small></div></div>
              <div className="item"><div className="txt"><b>Projeto e código</b><small><a href="https://github.com/LucasWernerCabral/Werner/tree/main/passagens-aereas" target="_blank" rel="noopener">github.com/LucasWernerCabral/Werner</a></small></div></div>
            </div>
            <button className="btn" type="button" style={{ marginTop: 12 }} onClick={() => repo.sair()}><Icone nome="sair" />Sair</button>
          </section>
        </div>
      </div>
    </>
  );
}

function MinhaConta() {
  const { repo, eu, atualizar, avisar } = useApp();
  const [nome, setNome] = useState(eu.nome);
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  async function salvar(ev: FormEvent) {
    ev.preventDefault(); setErro('');
    try { await repo.atualizarNome(nome); avisar('Nome salvo.'); atualizar(); } catch (e) { setErro(mensagem(e)); }
  }
  async function trocarSenha(ev: FormEvent) {
    ev.preventDefault(); setErro('');
    try {
      if (senha.length < 8) throw new Error('Use uma senha com pelo menos 8 caracteres.');
      await repo.definirSenha(senha); setSenha(''); avisar('Senha alterada.');
    } catch (e) { setErro(mensagem(e)); }
  }
  return (
    <section className="card">
      <h2><Icone nome="pessoas" />Minha conta</h2>
      <form onSubmit={salvar}>
        <label className="campo"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} required /></label>
        <label className="campo"><span>E-mail</span><input value={eu.email} disabled /></label>
        <button className="btn pri" type="submit" disabled={nome.trim() === eu.nome}>Salvar nome</button>
      </form>
      {repo.modo === 'supabase' && (
        <form onSubmit={trocarSenha} style={{ marginTop: 16 }}>
          <label className="campo"><span>Nova senha</span><input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" /></label>
          <button className="btn" type="submit" disabled={!senha}>Trocar senha</button>
        </form>
      )}
      {erro && <p className="erro-msg">{erro}</p>}
    </section>
  );
}

function Limites() {
  const { repo, avisar, atualizar } = useApp();
  const [c, setC] = useState<Config | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => { repo.configuracoes().then(setC, (e) => setErro(mensagem(e))); }, [repo]);
  if (!c) return <section className="card"><h2><Icone nome="engrenagem" />Limites do mês</h2>{erro ? <p className="erro-msg">{erro}</p> : <Vazio>Carregando…</Vazio>}</section>;
  return (
    <section className="card">
      <h2><Icone nome="engrenagem" />Limites e avisos</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>Para não passar dos planos gratuitos. Atingido o limite de consultas em tempo real, as pesquisas usam os preços das últimas 48 horas.</p>
      <form onSubmit={async (ev) => { ev.preventDefault(); setErro(''); try { await repo.salvarConfiguracoes(c); avisar('Configurações salvas.'); atualizar(); } catch (e) { setErro(mensagem(e)); } }}>
        <div className="linha">
          <label className="campo"><span>Consultas em tempo real (Google Flights)</span><input type="number" min={0} max={100000} value={c.limite_tempo_real_mes} onChange={(e) => setC({ ...c, limite_tempo_real_mes: Number(e.target.value) })} /><small>Plano grátis da SerpApi: 250</small></label>
          <label className="campo"><span>Mensagens de WhatsApp</span><input type="number" min={0} max={100000} value={c.limite_mensagens_mes} onChange={(e) => setC({ ...c, limite_mensagens_mes: Number(e.target.value) })} /></label>
          <label className="campo"><span>Horário do resumo diário</span><input type="time" value={c.horario_relatorio} onChange={(e) => setC({ ...c, horario_relatorio: e.target.value })} /></label>
        </div>
        <h3 style={{ margin: '16px 0 6px', fontSize: 15 }}>Como os avisos chegam</h3>
        <label className="marcar">
          <input type="checkbox" checked={c.canal_email} onChange={(e) => setC({ ...c, canal_email: e.target.checked })} />
          <span><b>Por e-mail</b><small>Sai do Gmail do Lucas, sem custo, até 100 por dia. Cada contato precisa ter o e-mail cadastrado.</small></span>
        </label>
        <label className="marcar">
          <input type="checkbox" checked={c.canal_whatsapp} onChange={(e) => setC({ ...c, canal_whatsapp: e.target.checked })} />
          <span><b>Por WhatsApp</b><small>Precisa de forma de pagamento na conta da Meta (cerca de R$ 0,32 por alerta). Sem ela, a Meta não entrega.</small></span>
        </label>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit">Salvar</button>
      </form>
    </section>
  );
}

const TIPO_FAV: Record<Favorito['tipo'], string> = { destino: 'Destino', pesquisa: 'Pesquisa', oferta: 'Oferta', viagem: 'Viagem planejada' };

function Favoritos() {
  const { repo, versao, atualizar, avisar, ir } = useApp();
  const favs = useCarregar(() => repo.favoritos(), [repo, versao]);
  const [nova, setNova] = useState(false);
  const [filtro, setFiltro] = useState<Favorito['tipo'] | ''>('');
  const lista = (favs.dados ?? []).filter((f) => !filtro || f.tipo === filtro);
  return (
    <section className="card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, flex: 1 }}><Icone nome="estrela" />Favoritos e viagens</h2>
        <button className="btn peq" type="button" onClick={() => setNova(true)}><Icone nome="mais" tam={16} />Viagem planejada</button>
      </div>
      <div className="filtros" style={{ marginTop: 10 }}>
        <select value={filtro} onChange={(e) => setFiltro(e.target.value as Favorito['tipo'] | '')} aria-label="Tipo"><option value="">Todos</option>{Object.entries(TIPO_FAV).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
      </div>
      {!favs.dados ? <Vazio>Carregando…</Vazio> : !lista.length ? <Vazio icone="estrela">Nada salvo. Nas ofertas, toque em “Favoritar”.</Vazio> : (
        <div className="lista">
          {lista.map((f) => {
            const o = (f.dados as { oferta?: Oferta }).oferta;
            const v = f.dados as { periodo?: string; orcamento?: number; destino?: string };
            return (
              <div className="item" key={f.id}>
                <div className="txt">
                  <b>{f.titulo}</b>
                  <small>{TIPO_FAV[f.tipo]} · salvo {haQuanto(f.criado_em)}{o ? ` · ${br(o.ida)}${o.volta ? ' a ' + br(o.volta) : ''}` : ''}{v.periodo ? ` · ${v.periodo}` : ''}{v.orcamento ? ` · até ${reais(v.orcamento)} por pessoa` : ''}</small>
                  {f.comprado && <div className="chips"><span className="chip ok">Comprada</span></div>}
                </div>
                <div className="acoes-item">
                  {o && <a className="btn leve" href={o.link} target="_blank" rel="noopener" aria-label={'Comprar ' + f.titulo}><Icone nome="externo" /></a>}
                  {(o || v.destino) && <button className="btn leve" type="button" title="Monitorar" aria-label={'Monitorar ' + f.titulo} onClick={() => ir('tarefas', { tipo: 'tarefa', tarefa: { nome: f.titulo, parametros: o ? { modalidade: 'tradicional', origens: [o.origem], destinos: [o.destino], ida: o.ida, volta: o.volta, adultos: o.adultos } : { modalidade: 'flexivel', origens: [], destinos: [v.destino!], adultos: 2 } } })}><Icone nome="relogio" /></button>}
                  <button className="btn leve" type="button" title={f.comprado ? 'Desmarcar compra' : 'Marcar como comprada'} aria-label={'Marcar compra de ' + f.titulo} onClick={async () => { await repo.salvarFavorito({ ...f, comprado: !f.comprado }); atualizar(); avisar(f.comprado ? 'Desmarcada.' : 'Marcada como comprada. Se houver tarefa para essa rota, pause-a em Tarefas.'); }}><Icone nome="ok" /></button>
                  <button className="btn leve" type="button" aria-label={'Excluir ' + f.titulo} style={{ color: 'var(--danger)' }} onClick={async () => { await repo.excluirFavorito(f.id); atualizar(); }}><Icone nome="lixeira" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {nova && <NovaViagem aoFechar={() => setNova(false)} />}
    </section>
  );
}

function NovaViagem({ aoFechar }: { aoFechar: () => void }) {
  const { repo, atualizar, avisar } = useApp();
  const [titulo, setTitulo] = useState('');
  const [destino, setDestino] = useState('');
  const [periodo, setPeriodo] = useState('');
  const [orcamento, setOrcamento] = useState('');
  const [erro, setErro] = useState('');
  return (
    <Janela titulo="Viagem planejada" texto="Guarde a ideia; depois transforme em pesquisa ou monitoramento." aoFechar={aoFechar}>
      <form onSubmit={async (ev) => {
        ev.preventDefault(); setErro('');
        try { await repo.salvarFavorito({ tipo: 'viagem', titulo, comprado: false, dados: { destino: destino.toUpperCase(), periodo, orcamento: orcamento ? Number(orcamento) : undefined } }); atualizar(); avisar('Viagem salva.'); aoFechar(); } catch (e) { setErro(mensagem(e)); }
      }}>
        <label className="campo"><span>Nome</span><input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Lua de mel na Europa" required /></label>
        <div className="linha">
          <label className="campo"><span>Destino (código, opcional)</span><input value={destino} onChange={(e) => setDestino(e.target.value)} maxLength={3} placeholder="LIS" /></label>
          <label className="campo"><span>Quando</span><input value={periodo} onChange={(e) => setPeriodo(e.target.value)} placeholder="Julho de 2027" /></label>
          <label className="campo"><span>Orçamento por pessoa</span><input type="number" min={0} value={orcamento} onChange={(e) => setOrcamento(e.target.value)} placeholder="R$" /></label>
        </div>
        {erro && <p className="erro-msg">{erro}</p>}
        <div className="botoes"><button className="btn" type="button" onClick={aoFechar}>Cancelar</button><button className="btn pri" type="submit">Salvar</button></div>
      </form>
    </Janela>
  );
}

function Moedas() {
  const [moeda, setMoeda] = useState<Moeda>('USD');
  const [valor, setValor] = useState('100');
  const [cotacao, setCotacao] = useState('');
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const total = Number(valor) * Number(cotacao.replace(',', '.'));
  return (
    <section className="card">
      <h2><Icone nome="globo" />Moedas</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>As fontes já devolvem os preços em reais, então as pesquisas não convertem nada. Para uma tarifa cobrada em outra moeda, faça a conta aqui com a cotação do seu banco ou cartão (que costuma incluir spread e IOF).</p>
      <div className="linha">
        <label className="campo"><span>Valor</span><input type="number" min={0} value={valor} onChange={(e) => setValor(e.target.value)} /></label>
        <label className="campo"><span>Moeda</span><select value={moeda} onChange={(e) => setMoeda(e.target.value as Moeda)}>{MOEDAS.filter(([c]) => c !== 'BRL').map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
        <label className="campo"><span>Cotação (R$)</span><input inputMode="decimal" value={cotacao} onChange={(e) => setCotacao(e.target.value)} placeholder="5,40" /></label>
        <label className="campo"><span>Data da cotação</span><input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
      </div>
      {total > 0 && <p style={{ margin: 0 }}><b>{reais(total, true)}</b> <span className="muted">estimado, cotação de {br(data)}. O valor cobrado pode ser diferente.</span></p>}
    </section>
  );
}

function PreferenciasPesquisa() {
  const { repo, avisar, atualizar } = useApp();
  const [p, setP] = useState<Preferencias | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => { repo.preferencias().then(setP, (e) => setErro(mensagem(e))); }, [repo]);
  if (!p) return <section className="card"><h2><Icone nome="aviao" />Preferências de pesquisa</h2>{erro ? <p className="erro-msg">{erro}</p> : <Vazio>Carregando…</Vazio>}</section>;
  const alternar = (cod: string) => setP({ ...p, aeroportos_proximos: p.aeroportos_proximos.includes(cod) ? p.aeroportos_proximos.filter((a) => a !== cod) : [...p.aeroportos_proximos, cod] });
  async function salvar(ev: FormEvent) {
    ev.preventDefault(); setErro('');
    try {
      await repo.salvarPreferencias({ ...p!, origem_padrao: p!.origem_padrao.toUpperCase(), aeroportos_proximos: p!.aeroportos_proximos.filter((a) => a !== p!.origem_padrao) });
      avisar('Preferências salvas.'); atualizar();
    } catch (e) { setErro(mensagem(e)); }
  }
  return (
    <section className="card">
      <h2><Icone nome="aviao" />Preferências de pesquisa</h2>
      <form onSubmit={salvar}>
        <div className="linha">
          <label className="campo"><span>Aeroporto de origem</span>
            <input value={p.origem_padrao} maxLength={3} onChange={(e) => setP({ ...p, origem_padrao: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} list="aeroportos" required />
            <datalist id="aeroportos">{AEROPORTOS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</datalist>
          </label>
          <label className="campo"><span>Adultos (padrão)</span>
            <input type="number" min={1} max={9} value={p.adultos_padrao} onChange={(e) => setP({ ...p, adultos_padrao: Number(e.target.value) })} />
          </label>
        </div>
        <div className="campo"><span>Aeroportos próximos para comparar (item 8)</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {AEROPORTOS.filter(([c]) => c !== p.origem_padrao).map(([c, n]) => {
              const on = p.aeroportos_proximos.includes(c);
              return <button key={c} type="button" className={'btn peq' + (on ? ' pri' : '')} aria-pressed={on} onClick={() => alternar(c)}>{c} · {n}</button>;
            })}
          </div>
          <small>Usados no Explorador (opção “incluir aeroportos próximos”) e no comparador de aeroportos.</small>
        </div>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit">Salvar preferências</button>
      </form>
    </section>
  );
}

function Registro() {
  const { repo } = useApp();
  const { dados, erro } = useCarregar(async () => ({ atividades: await repo.atividades(50) }), [repo]);
  return (
    <section className="card">
      <h2><Icone nome="relogio" />Registro de atividades</h2>
      {erro && <p className="erro-msg">{erro}</p>}
      {!dados ? <Vazio>Carregando…</Vazio> : dados.atividades.length === 0 ? <Vazio>Nada registrado ainda.</Vazio> : (
        <div className="lista" style={{ maxHeight: 520, overflow: 'auto' }}>
          {dados.atividades.map((a) => (
            <div className="item" key={a.id}>
              <div className="txt"><b style={{ fontWeight: 500 }}>{a.detalhe}</b>
                <small>{dataHora(a.criado_em)}</small></div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function DadosDemo() {
  const { repo, avisar, atualizar } = useApp();
  const [copia, setCopia] = useState('');
  const [colado, setColado] = useState('');
  const [erro, setErro] = useState('');
  const [recomecar, setRecomecar] = useState(false);
  return (
    <section className="card">
      <h2><Icone nome="documento" />Dados da demonstração</h2>
      <p className="muted" style={{ marginTop: 0 }}>Ficam só neste navegador. Para levar a outro aparelho, gere a cópia, copie e cole no outro.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button className="btn" type="button" onClick={() => setCopia(repo.exportar?.() ?? '')}><Icone nome="copiar" />Gerar cópia</button>
        <button className="btn perigo" type="button" onClick={() => setRecomecar(true)}>Recomeçar do zero</button>
      </div>
      {copia && (
        <div className="campo"><span>Cópia de segurança</span>
          <textarea readOnly value={copia} rows={4} onFocus={(e) => e.currentTarget.select()} />
          <button className="btn peq" type="button" style={{ justifySelf: 'start' }} onClick={async () => {
            try { await navigator.clipboard.writeText(copia); avisar('Cópia copiada.'); } catch { avisar('Selecione o texto e copie.'); }
          }}><Icone nome="copiar" />Copiar</button>
        </div>
      )}
      <div className="campo"><span>Restaurar uma cópia</span>
        <textarea value={colado} onChange={(e) => setColado(e.target.value)} rows={3} placeholder="Cole aqui a cópia gerada em outro aparelho" />
      </div>
      {erro && <p className="erro-msg">{erro}</p>}
      <button className="btn" type="button" disabled={!colado.trim()} onClick={() => {
        setErro('');
        try { repo.importar?.(colado); setColado(''); avisar('Cópia restaurada.'); atualizar(); } catch (e) { setErro(mensagem(e)); }
      }}>Restaurar</button>
      {recomecar && (
        <Confirmar titulo="Recomeçar a demonstração?" texto="Apaga o que foi feito neste navegador e volta aos dados iniciais." botao="Recomeçar" perigo
          aoFechar={() => setRecomecar(false)} aoConfirmar={() => { repo.reiniciar?.(); }} />
      )}
    </section>
  );
}
