import { useState } from 'react'
import { TAXA_B3_ESTIMADA, brl, taxaB3 } from '../lib/custos'

export function Custos() {
  const [valor, setValor] = useState(500)
  return (
    <div className="pilha">
      <section className="cartao">
        <h2>Calculadora da taxa B3 (estimativa)</h2>
        <p className="suave">Referência inicial de {(TAXA_B3_ESTIMADA * 100).toFixed(3).replace('.', ',')}% por operação, sujeita à tabela oficial vigente.</p>
        <label className="campo-linha">Valor da operação (R$)
          <input type="number" min={0} step={50} value={valor} onChange={(e) => setValor(Math.max(0, Number(e.target.value)))} />
        </label>
        <p className="destaque">Taxa estimada: <strong>{brl(taxaB3(valor))}</strong></p>
      </section>
      <div className="alerta info">Corretagem, custódia, liquidação, IR e custo médio entram na Fase 05, junto com o cadastro de operações.</div>
    </div>
  )
}
