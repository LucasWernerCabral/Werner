import { FASES, MODULOS, type Modulo } from '../modulos';
import { Cabecalho, Icone } from '../ui';

const css = `
.construcao{display:grid;gap:14px;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)}
@media (max-width:899px){.construcao{grid-template-columns:minmax(0,1fr)}}
.construcao .capa{position:relative;overflow:hidden;border-radius:var(--r);padding:24px;color:#fff;min-height:220px;display:flex;flex-direction:column;justify-content:flex-end;gap:8px;
  background:radial-gradient(90% 90% at 100% 0%,rgba(249,115,22,.35),transparent 60%),linear-gradient(150deg,#0b3b4f,#0e5c6b 60%,#0d9488)}
.construcao .capa .grande{position:absolute;right:-18px;top:-18px;opacity:.16}
.construcao .capa b{font:700 22px/1.2 var(--hf)}
.construcao .capa p{margin:0;color:#d4f0ec;max-width:52ch}
.construcao ul{margin:0;padding:0;list-style:none;display:grid;gap:10px}
.construcao li{display:flex;gap:10px;align-items:flex-start}
.construcao li svg{color:var(--brand-ink);margin-top:2px}
.outros{display:flex;flex-wrap:wrap;gap:8px}
.outros a{text-decoration:none}
`;

export function EmConstrucao({ modulo }: { modulo: Modulo }) {
  const fase = FASES[modulo.fase - 1];
  const mesmaFase = MODULOS.filter((m) => m.fase === modulo.fase && m.id !== modulo.id);
  return (
    <>
      <style>{css}</style>
      <Cabecalho titulo={modulo.nome} texto={`Módulo ${modulo.numero} de 15 · item ${modulo.itens} do projeto`}>
        <span className="chip destaque">Entra na Fase {modulo.fase}</span>
      </Cabecalho>
      <div className="construcao">
        <div className="capa">
          <span className="grande"><Icone nome={modulo.icone} tam={180} /></span>
          <span className="chip" style={{ alignSelf: 'flex-start', background: 'rgba(255,255,255,.16)', color: '#fff' }}>Fase {fase.n} · {fase.nome}</span>
          <b>{modulo.resumo}</b>
          <p>{fase.conteudo}.</p>
        </div>
        <section className="card">
          <h2><Icone nome="ok" />O que vai ter</h2>
          <ul>{modulo.recursos.map((r) => <li key={r}><Icone nome="ok" tam={18} /><span>{r}</span></li>)}</ul>
        </section>
      </div>
      {mesmaFase.length > 0 && (
        <section className="card" style={{ marginTop: 14 }}>
          <h2>Também na Fase {modulo.fase}</h2>
          <div className="outros">
            {mesmaFase.map((m) => <a key={m.id} className="btn peq" href={'#' + m.id}><Icone nome={m.icone} tam={18} />{m.nome}</a>)}
          </div>
        </section>
      )}
    </>
  );
}
