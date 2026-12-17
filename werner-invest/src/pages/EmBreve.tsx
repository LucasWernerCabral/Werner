import type { Modulo } from '../lib/modulos'
import { Icon } from '../components/Icon'

export function EmBreve({ modulo }: { modulo: Modulo }) {
  return (
    <section className="cartao em-breve">
      <div className="em-breve-icone"><Icon nome={modulo.icone} size={36} /></div>
      <h2>{modulo.titulo}</h2>
      <p>{modulo.resumo}</p>
      <p className="suave">Previsto para a {modulo.fase} · seção {modulo.secaoPdf} do documento de requisitos.</p>
    </section>
  )
}
