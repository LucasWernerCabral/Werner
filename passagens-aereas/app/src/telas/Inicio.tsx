// Aba Início: escrever o que quer, três caminhos grandes e o que está sendo vigiado.
import { useEffect, useState, type FormEvent } from 'react';
import { hojeMaceio } from '../../../supabase/functions/_shared/datas.ts';
import { interpretarFrase } from '../../../supabase/functions/_shared/linguagem.ts';
import { destino } from '../../../supabase/functions/_shared/destinos.ts';
import { reais } from '../componentes';
import { useApp } from '../contexto';
import type { Alerta, Tarefa } from '../dados/motor';
import { Icone, haQuanto } from '../ui';
import { melhorPrecoDaTarefa } from './Vigiando';

const EXEMPLOS = ['Praia no Brasil em março', 'Europa em julho até R$ 4.000', 'Buenos Aires em maio, 5 dias'];

export function Inicio() {
  const { repo, eu, prefs, versao, ir } = useApp();
  const [frase, setFrase] = useState('');
  const [tarefas, setTarefas] = useState<{ t: Tarefa; preco: number | null }[] | null>(null);
  const [avisos, setAvisos] = useState<Alerta[]>([]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [ts, al] = await Promise.all([repo.tarefas(), repo.alertas(3)]);
      const ativas = ts.filter((t) => t.status !== 'encerrada').slice(0, 4);
      const comPreco = await Promise.all(ativas.map(async (t) => ({ t, preco: await melhorPrecoDaTarefa(repo, t.id) })));
      if (vivo) { setTarefas(comPreco); setAvisos(al); }
    })();
    return () => { vivo = false; };
  }, [repo, versao]);

  function procurar(ev?: FormEvent, texto = frase) {
    ev?.preventDefault();
    if (!texto.trim()) { ir('buscar'); return; }
    const r = interpretarFrase(texto, { hoje: hojeMaceio(), origemPadrao: prefs.origem_padrao, adultosPadrao: prefs.adultos_padrao });
    ir('buscar', { tipo: 'pesquisa', parametros: r.parametros, rodar: true });
  }

  const primeiroNome = eu.nome.split(' ')[0];
  return (
    <>
      <style>{CSS_INICIO}</style>
      <section className="ola">
        <h1>Para onde vamos{primeiroNome ? `, ${primeiroNome}` : ''}? ✈️</h1>
        <form className="frase" onSubmit={procurar}>
          <input value={frase} onChange={(e) => setFrase(e.target.value)} placeholder="Ex.: Lisboa em maio" aria-label="O que vocês procuram" enterKeyHint="search" />
          <button className="btn pri" type="submit" aria-label="Procurar"><Icone nome="busca" /><span className="so-largo">Procurar</span></button>
        </form>
        <div className="exemplos">{EXEMPLOS.map((e) => <button key={e} type="button" onClick={() => { setFrase(e); procurar(undefined, e); }}>{e}</button>)}</div>
      </section>

      <div className="caminhos">
        <button type="button" className="caminho" onClick={() => ir('buscar', { tipo: 'pesquisa', rodar: false, parametros: { modalidade: 'exploratoria', origens: [prefs.origem_padrao], destinos: [], adultos: prefs.adultos_padrao } })}>
          <span className="ic" style={{ background: 'var(--tint)', color: 'var(--brand-ink)' }}><Icone nome="globo" tam={28} /></span>
          <b>Achar destino barato</b><small>Diga só o mês; eu mostro os lugares mais baratos</small>
        </button>
        <button type="button" className="caminho" onClick={() => ir('buscar', { tipo: 'pesquisa', rodar: false, parametros: { modalidade: 'tradicional', origens: [prefs.origem_padrao], destinos: [''], adultos: prefs.adultos_padrao } })}>
          <span className="ic" style={{ background: '#e8effe', color: '#2952c4' }}><Icone nome="aviao" tam={28} /></span>
          <b>Pesquisar uma viagem</b><small>Já sabe o destino? Veja os voos e preços de agora</small>
        </button>
        <button type="button" className="caminho" onClick={() => ir('vigiando')}>
          <span className="ic" style={{ background: 'var(--accent-tint)', color: 'var(--accent-ink)' }}><Icone nome="sino" tam={28} /></span>
          <b>Vigiar um preço</b><small>Eu acompanho todo dia e aviso por e-mail</small>
        </button>
      </div>

      <div className="dupla">
        <section className="card">
          <div className="cab-sec"><h2>Vigiando agora</h2><button type="button" className="link-sec" onClick={() => ir('vigiando')}>Ver tudo</button></div>
          {!tarefas ? <p className="muted">Carregando…</p> : !tarefas.length ? (
            <p className="muted" style={{ margin: 0 }}>Nada ainda. Faça uma busca e toque em <b>Me avise se baixar</b>.</p>
          ) : (
            <div className="lista">
              {tarefas.map(({ t, preco }) => (
                <button key={t.id} type="button" className="item linha-botao" onClick={() => ir('vigiando')}>
                  <span className="txt"><b>{t.nome}</b><small>{t.status === 'pausada' ? 'Pausada' : t.ultimaExecucao ? `Conferido ${haQuanto(t.ultimaExecucao)}` : 'Ainda não conferido'}</small></span>
                  <b className="num">{preco ? reais(preco) : '—'}</b>
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <div className="cab-sec"><h2>Últimos avisos</h2><button type="button" className="link-sec" onClick={() => ir('alertas')}>Ver todos</button></div>
          {!avisos.length ? <p className="muted" style={{ margin: 0 }}>Quando um preço baixar, o aviso aparece aqui e chega por e-mail.</p> : (
            <div className="lista">
              {avisos.map((a) => (
                <a key={a.id} className="item linha-botao" href={a.oferta.link} target="_blank" rel="noopener">
                  <span className="txt"><b>{destino(a.oferta.origem)?.cidade ?? a.oferta.origem} → {a.oferta.destinoNome}</b><small>{a.titulo} · {haQuanto(a.criadoEm)}</small></span>
                  <b className="num" style={{ color: 'var(--ok)' }}>{reais(a.oferta.precoPorPessoa)}</b>
                </a>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

export const CSS_INICIO = `
.ola{text-align:center;padding:clamp(8px,4vw,36px) 0 clamp(14px,3vw,24px);max-width:720px;margin:0 auto}
.ola h1{font-size:clamp(27px,5.5vw,40px);font-weight:700;line-height:1.15;margin-bottom:16px}
.frase{display:flex;gap:8px;background:var(--card);border:1.5px solid var(--line);border-radius:18px;padding:6px;box-shadow:var(--sh)}
.frase:focus-within{border-color:var(--brand)}
.frase input{flex:1;border:0;background:none;font-size:17px;padding:0 12px;min-height:52px;outline:none}
.frase .btn{min-height:52px;border-radius:13px;padding:0 18px}
.exemplos{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:12px}
.exemplos button{border:0;background:var(--soft);border-radius:999px;padding:8px 14px;font-size:14px;color:var(--ink2);cursor:pointer;min-height:40px}
.caminhos{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));margin:8px 0 18px}
.caminho{display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto;column-gap:14px;align-items:center;text-align:left;background:var(--card);border:1.5px solid var(--line);border-radius:20px;padding:18px;cursor:pointer;box-shadow:var(--sh);min-height:96px}
.caminho:hover{border-color:var(--brand)}
.caminho .ic{grid-row:1 / span 2;width:56px;height:56px;border-radius:16px;display:grid;place-items:center}
.caminho b{font:700 18px var(--hf);color:var(--ink)}
.caminho small{color:var(--muted);font-size:14px;line-height:1.35}
.cab-sec{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.cab-sec h2{margin:0;font-size:18px}
.link-sec{background:none;border:0;color:var(--brand-ink);font-weight:600;cursor:pointer;min-height:40px}
.linha-botao{width:100%;background:none;border:0;border-top:1px solid var(--line);text-align:left;cursor:pointer;text-decoration:none;color:inherit}
.lista .linha-botao:first-child{border-top:0}
@media (max-width:600px){.so-largo{display:none}}
`;
