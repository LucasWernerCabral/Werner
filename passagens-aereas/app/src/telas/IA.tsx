import { useEffect, useState, type FormEvent } from 'react';
import { classificar, estatisticas, NOME_OPORTUNIDADE, serie, tendencia, type ClasseOportunidade } from '../../../supabase/functions/_shared/analise.ts';
import { hojeMaceio } from '../../../supabase/functions/_shared/datas.ts';
import { EXEMPLOS_FRASES, interpretarFrase, type Interpretacao } from '../../../supabase/functions/_shared/linguagem.ts';
import { reais, rotuloLocal } from '../componentes';
import { useApp } from '../contexto';
import { Cabecalho, Icone, Vazio } from '../ui';
import { descreverChave } from './Historico';
import { NOME_FREQ } from './Tarefas';

interface Leitura { chave: string; rota: string; sub: string; ultimo: number; classe: ClasseOportunidade; criterio: string; tend: string; menor: number | null; media: number | null }
const ORDEM: Record<ClasseOportunidade, number> = { excelente: 0, boa: 1, media: 2, acima: 3, insuficiente: 4 };

export function IA() {
  const { repo, prefs, versao, ir } = useApp();
  const [texto, setTexto] = useState('');
  const [r, setR] = useState<Interpretacao | null>(null);
  const [leituras, setLeituras] = useState<Leitura[] | null>(null);

  function entender(ev?: FormEvent, t = texto) {
    ev?.preventDefault();
    if (!t.trim()) return;
    setR(interpretarFrase(t, { hoje: hojeMaceio(), origemPadrao: prefs.origem_padrao, adultosPadrao: prefs.adultos_padrao }));
  }

  useEffect(() => {
    let vivo = true;
    (async () => {
      const rotas = (await repo.rotasMonitoradas()).slice(0, 25);
      const out: Leitura[] = [];
      for (const rt of rotas) {
        const pts = await repo.historico(rt.chaveRota);
        const s = serie(pts); const ult = s[s.length - 1];
        if (!ult) continue;
        const c = classificar(ult.precoPorPessoa, s.slice(0, -1));
        const td = tendencia(pts); const e = estatisticas(pts);
        out.push({ chave: rt.chaveRota, rota: `${rt.origem} → ${rotuloLocal(rt.destino)}`, sub: descreverChave(rt.chaveRota), ultimo: ult.precoPorPessoa, classe: c.classe, criterio: c.criterio,
          tend: td.tendencia === 'caindo' ? 'caindo' : td.tendencia === 'subindo' ? 'subindo' : td.tendencia === 'estavel' ? 'estável' : 'sem dados', menor: e.menor, media: e.media });
      }
      if (vivo) setLeituras(out.sort((a, b) => ORDEM[a.classe] - ORDEM[b.classe] || a.ultimo - b.ultimo));
    })();
    return () => { vivo = false; };
  }, [repo, versao]);

  function pesquisar() {
    if (!r) return;
    const p = r.parametros;
    if (p.modalidade === 'exploratoria') ir('explorador', { tipo: 'pesquisa', parametros: p, rodar: true });
    else if (p.modalidade === 'flexivel' && p.destinos.length === 1) ir('calendario', { tipo: 'pesquisa', parametros: p, rodar: true });
    else ir('pesquisa', { tipo: 'pesquisa', parametros: p, rodar: true });
  }
  function monitorar() {
    if (!r) return;
    const nome = texto.trim().length > 60 ? texto.trim().slice(0, 57) + '…' : texto.trim();
    ir('tarefas', { tipo: 'tarefa', tarefa: { nome, descricao: texto.trim(), parametros: r.parametros, frequencia: r.frequencia, criterios: { menorPreco: true, quedaPct: r.quedaPct ?? 10, precoMax: r.precoMax } } });
  }

  return (
    <>
      <Cabecalho titulo="Pergunte em português" texto="Escreva como se estivesse conversando. A plataforma transforma o pedido numa pesquisa ou num monitoramento, mostrando o que entendeu antes de rodar. Funciona sem custo de IA, por regras." />
      <form className="card" onSubmit={entender} style={{ marginBottom: 14 }}>
        <label className="campo"><span>O que você procura?</span>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} placeholder="Ex.: Tenho férias em janeiro e moro em Alagoas. Quais são os destinos mais baratos?" />
        </label>
        <button className="btn pri" type="submit"><Icone nome="brilho" />Entender</button>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
          {EXEMPLOS_FRASES.map((f) => <button key={f} type="button" className="chip" style={{ border: 0, cursor: 'pointer', whiteSpace: 'normal', textAlign: 'left', padding: '6px 10px', flex: '0 1 auto', maxWidth: '100%', borderRadius: 12 }} onClick={() => { setTexto(f); entender(undefined, f); }}>{f}</button>)}
        </div>
      </form>

      {r && (
        <section className="card" style={{ marginBottom: 14 }}>
          <h3 style={{ marginTop: 0 }}>Entendi assim</h3>
          <ul style={{ margin: '0 0 10px', paddingLeft: 20 }}>{r.entendido.map((x) => <li key={x}>{x}</li>)}</ul>
          {r.suposicoes.length > 0 && <div className="aviso"><Icone nome="info" /><span>Supus: {r.suposicoes.join('; ')}. Dá para ajustar depois na tela.</span></div>}
          {r.acao === 'monitorar' && <p className="muted" style={{ fontSize: 14 }}>Monitoramento: {NOME_FREQ[r.frequencia].toLowerCase()}{r.quedaPct ? `, avisando quando cair ${r.quedaPct}% ou mais` : ''}{r.precoMax ? `, ou quando ficar até ${reais(r.precoMax)} por pessoa` : ''}.</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className={'btn ' + (r.acao === 'monitorar' ? '' : 'pri')} type="button" onClick={pesquisar}><Icone nome="busca" />Pesquisar agora</button>
            <button className={'btn ' + (r.acao === 'monitorar' ? 'pri' : '')} type="button" onClick={monitorar}><Icone nome="relogio" />Criar monitoramento</button>
          </div>
        </section>
      )}

      <section className="card">
        <h3 style={{ marginTop: 0 }}>Análise das rotas monitoradas</h3>
        <p className="muted" style={{ fontSize: 14, marginTop: 4 }}>Cada preço é comparado com o histórico da mesma viagem. Tendência é estimativa, não garantia.</p>
        {!leituras ? <p className="muted">Analisando…</p> : !leituras.length ? <Vazio icone="grafico">Sem histórico ainda. Crie tarefas para começar a acompanhar.</Vazio> : (
          <div className="lista">
            {leituras.map((l) => (
              <button key={l.chave} type="button" className="item" style={{ width: '100%', background: 'none', border: 0, borderTop: '1px solid var(--line)', textAlign: 'left', cursor: 'pointer' }} onClick={() => ir('historico', { tipo: 'historico', chaveRota: l.chave })}>
                <span className="txt">
                  <b>{l.rota}</b>
                  <small>{l.sub} · {l.criterio}</small>
                  <span className="chips">
                    <span className={'chip ' + (l.classe === 'excelente' || l.classe === 'boa' ? 'ok' : l.classe === 'acima' ? 'erro' : '')}>{NOME_OPORTUNIDADE[l.classe]}</span>
                    <span className={'chip ' + (l.tend === 'caindo' ? 'ok' : l.tend === 'subindo' ? 'atencao' : '')}>Tendência: {l.tend}</span>
                    {l.menor !== null && <span className="chip">menor já visto {reais(l.menor)}</span>}
                  </span>
                </span>
                <b className="num">{reais(l.ultimo)}</b>
              </button>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
