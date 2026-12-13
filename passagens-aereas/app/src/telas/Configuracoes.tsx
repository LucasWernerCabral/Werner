import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../contexto';
import { NOME_PAPEL } from '../dados/permissoes';
import type { Moeda, Preferencias } from '../dados/tipos';
import { Cabecalho, Confirmar, Icone, Vazio, dataHora, mensagem, useCarregar } from '../ui';

const AEROPORTOS = [
  ['MCZ', 'Maceió'], ['REC', 'Recife'], ['AJU', 'Aracaju'], ['SSA', 'Salvador'], ['JPA', 'João Pessoa'],
] as const;
const MOEDAS: [Moeda, string][] = [['BRL', 'Real (R$)'], ['USD', 'Dólar americano (US$)'], ['EUR', 'Euro (€)'], ['GBP', 'Libra esterlina (£)']];

export function Configuracoes() {
  const { repo, eu, admin, versao } = useApp();
  return (
    <>
      <Cabecalho titulo="Configurações" texto="Sua conta, preferências de pesquisa, registro de atividades e dados." />
      <div className="dupla">
        <div className="pilha" style={{ alignContent: 'start' }}>
          <MinhaConta />
          <PreferenciasPesquisa />
          {repo.modo === 'demo' ? <DadosDemo /> : (
            <section className="card"><h2><Icone nome="cadeado" />Dados</h2>
              <p className="muted" style={{ margin: 0 }}>Os dados ficam no banco do Supabase, protegidos pelas regras de acesso: cada pessoa vê só o que foi liberado para ela.</p></section>
          )}
        </div>
        <div className="pilha" style={{ alignContent: 'start' }}>
          <Registro key={versao} />
          <section className="card">
            <h2><Icone nome="info" />Sobre</h2>
            <div className="lista">
              <div className="item"><div className="txt"><b>Versão</b><small>Fase 1 – estrutura inicial · modo {repo.modo === 'demo' ? 'demonstração' : 'Supabase'}</small></div></div>
              <div className="item"><div className="txt"><b>Sua conta</b><small>{eu.email} · {admin ? NOME_PAPEL.admin : NOME_PAPEL.usuario}</small></div></div>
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
  const [erro, setErro] = useState('');
  async function salvar(ev: FormEvent) {
    ev.preventDefault(); setErro('');
    try { await repo.atualizarPerfil(eu.id, { nome }); avisar('Nome salvo.'); atualizar(); } catch (e) { setErro(mensagem(e)); }
  }
  return (
    <section className="card">
      <h2><Icone nome="pessoas" />Minha conta</h2>
      <form onSubmit={salvar}>
        <label className="campo"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} required /></label>
        <label className="campo"><span>E-mail</span><input value={eu.email} disabled /></label>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit" disabled={nome.trim() === eu.nome}>Salvar nome</button>
      </form>
    </section>
  );
}

function PreferenciasPesquisa() {
  const { repo, avisar } = useApp();
  const [p, setP] = useState<Preferencias | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => { repo.preferencias().then(setP, (e) => setErro(mensagem(e))); }, [repo]);
  if (!p) return <section className="card"><h2><Icone nome="aviao" />Preferências de pesquisa</h2>{erro ? <p className="erro-msg">{erro}</p> : <Vazio>Carregando…</Vazio>}</section>;
  const alternar = (cod: string) => setP({ ...p, aeroportos_proximos: p.aeroportos_proximos.includes(cod) ? p.aeroportos_proximos.filter((a) => a !== cod) : [...p.aeroportos_proximos, cod] });
  async function salvar(ev: FormEvent) {
    ev.preventDefault(); setErro('');
    try {
      await repo.salvarPreferencias({ ...p!, origem_padrao: p!.origem_padrao.toUpperCase(), aeroportos_proximos: p!.aeroportos_proximos.filter((a) => a !== p!.origem_padrao) });
      avisar('Preferências salvas.');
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
          <label className="campo"><span>Moeda dos preços</span>
            <select value={p.moeda} onChange={(e) => setP({ ...p, moeda: e.target.value as Moeda })}>{MOEDAS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
          </label>
        </div>
        <div className="campo"><span>Aeroportos próximos para comparar (item 8)</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {AEROPORTOS.filter(([c]) => c !== p.origem_padrao).map(([c, n]) => {
              const on = p.aeroportos_proximos.includes(c);
              return <button key={c} type="button" className={'btn peq' + (on ? ' pri' : '')} aria-pressed={on} onClick={() => alternar(c)}>{c} · {n}</button>;
            })}
          </div>
          <small>Os valores sempre aparecem também convertidos para reais, com a cotação usada (item 19).</small>
        </div>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit">Salvar preferências</button>
      </form>
    </section>
  );
}

function Registro() {
  const { repo } = useApp();
  const { dados, erro } = useCarregar(async () => {
    const [atividades, perfis] = await Promise.all([repo.atividades(50), repo.perfis()]);
    return { atividades, nomes: new Map(perfis.map((p) => [p.id, p.nome])) };
  }, [repo]);
  return (
    <section className="card">
      <h2><Icone nome="relogio" />Registro de atividades</h2>
      {erro && <p className="erro-msg">{erro}</p>}
      {!dados ? <Vazio>Carregando…</Vazio> : dados.atividades.length === 0 ? <Vazio>Nada registrado ainda.</Vazio> : (
        <div className="lista" style={{ maxHeight: 520, overflow: 'auto' }}>
          {dados.atividades.map((a) => (
            <div className="item" key={a.id}>
              <div className="txt"><b style={{ fontWeight: 500 }}>{a.detalhe}</b>
                <small>{dataHora(a.criado_em)}{a.usuario_id ? ' · ' + (dados.nomes.get(a.usuario_id) ?? 'outra pessoa') : ''}</small></div>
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
