"""Tributação do período usada pelo backtesting (pessoa física residente). Regras por vigência, sem retroagir.

Premissas declaradas (as mesmas do app; as "a confirmar" seguem marcadas no relatório):
- JCP: IRRF 15% até 31/12/2025; 17,5% a partir de 01/01/2026 (LC 224/2025).
- Dividendos: isentos até 31/12/2025; a partir de 2026, IRRF de 10% sobre o TOTAL pago no mês pela mesma fonte
  (CNPJ) quando esse total passa de R$ 50.000 (Lei 15.270/2025). Com aportes de R$ 500/mês nunca ocorre, mas fica implementado.
- Rendimento de FII: isenção condicional (premissa a confirmar) — tratado como isento e sinalizado.
- Amortização e restituição de capital: devolução de capital, sem IR e FORA da renda de dividendos.
- Renda fixa (CDI): tabela regressiva por lote (22,5/20/17,5/15%) sobre o ganho no resgate; sem come-cotas
  (premissa: título/CDB, não fundo).
- Venda de ações (só ocorre em deslistagem com valor de saída): 15% sobre o ganho, isenta se o total vendido de
  ações no mês for até R$ 20.000.
"""
from __future__ import annotations

from datetime import date

PREMISSAS_A_CONFIRMAR = (
    "Rendimento de FII tratado como isento (isenção condicional a confirmar).",
    "Renda fixa modelada como título/CDB a 100% do CDI, sem come-cotas.",
)


def aliquota_jcp(pagamento: date) -> float:
    return 0.15 if pagamento < date(2026, 1, 1) else 0.175


def aliquota_renda_fixa(dias: int) -> float:
    if dias <= 180:
        return 0.225
    if dias <= 360:
        return 0.20
    if dias <= 720:
        return 0.175
    return 0.15


def ir_proventos_do_mes(pagamentos: list[tuple[str, str | None, date, float]]) -> list[float]:
    """IR de cada pagamento [(tipo, cnpj, data_pagamento, valor_bruto)] de UM mês, na mesma ordem.

    Dividendos a partir de 2026: 10% sobre o total do mês por CNPJ quando o total passa de R$ 50.000 (sem CNPJ, por
    pagamento — conservador)."""
    soma_div: dict[str, float] = {}
    for i, (tipo, cnpj, d, v) in enumerate(pagamentos):
        if tipo == "dividendo" and d >= date(2026, 1, 1):
            k = cnpj or f"sem_cnpj:{i}"
            soma_div[k] = soma_div.get(k, 0.0) + v
    out = []
    for i, (tipo, cnpj, d, v) in enumerate(pagamentos):
        if tipo == "jcp":
            out.append(v * aliquota_jcp(d))
        elif tipo == "dividendo" and d >= date(2026, 1, 1):
            out.append(v * 0.10 if soma_div[cnpj or f"sem_cnpj:{i}"] > 50000 else 0.0)
        else:
            out.append(0.0)
    return out


def ir_venda_acoes(total_vendido_mes: float, ganho: float) -> float:
    if ganho <= 0 or total_vendido_mes <= 20000:
        return 0.0
    return ganho * 0.15


def e_renda(tipo: str) -> bool:
    """Amortização e restituição de capital não são renda (não entram na média de dividendos)."""
    return tipo in ("dividendo", "jcp", "rendimento")
