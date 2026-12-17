"""Motor diário do backtesting (bt-v1). Determinístico: mesma base + mesma configuração = mesmo resultado.

Metodologia (documentada em backtesting/README.md):
1. A cada pregão: rende a renda fixa pelo CDI do dia; aplica eventos corporativos na data-ex; registra o direito aos
   proventos no fechamento da data-com; credita proventos só na data de pagamento (uma vez por provento); trata
   deslistagens pelo valor de saída.
2. No n-ésimo pregão de cada mês (dia da decisão): deposita o aporte na renda fixa e a estratégia decide só com o que
   era conhecido naquele dia (sinais publicados até a data, fechamentos até a data).
3. As ordens são executadas no pregão SEGUINTE (abertura ou fechamento, configurável), conferindo cotação, liquidez
   (participação máxima no volume do dia), custos e saldo. O que não for executado volta para a reserva da classe.
4. Sem vendas para rebalancear. Dado ausente nunca vira zero: gera validação; validação crítica suspende as métricas.
"""
from __future__ import annotations

import hashlib
import json
import math
from dataclasses import asdict, dataclass, field, replace
from datetime import date

from . import VERSAO_MOTOR
from .dados import BaseHistorica
from .estrategias import Estrategia
from .selecao import CLASSES, Ativo, Candidato, Entrada, Parametros, ajustar_quantidade, destino_por_classe, elegibilidade, r2, selecionar
from .sinais import LookAheadError, ProvedorSinais, Sinal
from .tributacao import aliquota_renda_fixa, e_renda, ir_proventos_do_mes, ir_venda_acoes

METAS_PADRAO = {"rf": 80.0, "acao": 10.0, "fii": 5.0, "etf": 5.0, "bdr": 0.0}


@dataclass(frozen=True)
class Configuracao:
    inicio: date
    fim: date
    aporte_mensal: float = 500.0
    capital_inicial: float = 0.0
    #: False = aporte nominal fixo; True = corrigido pelo IPCA conhecido na data (até o mês m-2)
    corrigir_ipca: bool = False
    #: n-ésimo pregão do mês em que se decide (1 = primeiro; -1 = último)
    pregao_do_aporte: int = 1
    #: execução no pregão seguinte à decisão: abertura | fechamento
    execucao: str = "abertura"
    reinvestir: bool = True
    metas: dict = field(default_factory=lambda: dict(METAS_PADRAO))
    participacao_max_volume_pct: float = 1.0
    defasagem_max_pregoes: int = 3
    #: premissa do backtest (D-082): o titular confirma a flexibilização de "carteira em formação" (sem ela, uma carteira
    #: que começa do zero nunca compraria ações); scores, impedimentos e reserva nunca são flexibilizados
    params: Parametros = field(default_factory=lambda: Parametros(confirma_formacao=True))

    def chave(self) -> dict:
        d = asdict(self)
        d["inicio"], d["fim"] = self.inicio.isoformat(), self.fim.isoformat()
        d["metas"] = dict(sorted(self.metas.items()))
        return d


#: abrangência de cada validação crítica (D-081 revisada): integral invalida a execução; patrimonial suspende as
#: métricas que dependem da avaliação do patrimônio; cdi suspende só o que depende do CDI.
ESCOPO = {"sem_pregoes": "integral", "indice_ausente": "integral", "look_ahead": "integral", "provento_duplicado": "integral",
          "divergencia_reconstrucao": "integral", "saldo_insuficiente": "integral",
          "sem_preco_posicao": "patrimonial", "indice_sem_nivel": "patrimonial", "fracao_sem_preco": "patrimonial",
          "deslistagem_sem_valor": "patrimonial", "ipca_ausente": "patrimonial", "cdi_ausente": "patrimonial", "cdi_ausente_sem_rf": "cdi"}


@dataclass
class Validacao:
    nivel: str          # critica | aviso | info
    codigo: str
    data: date | None
    mensagem: str
    ticker: str | None = None
    escopo: str | None = None   # integral | patrimonial | cdi (só nas críticas)


@dataclass
class Resultado:
    estrategia: Estrategia
    config: Configuracao
    versao_motor: str
    hash_execucao: str
    patrimonio: list[dict] = field(default_factory=list)
    operacoes: list[dict] = field(default_factory=list)
    proventos: list[dict] = field(default_factory=list)
    decisoes: list[dict] = field(default_factory=list)
    fechamentos_mes: list[dict] = field(default_factory=list)
    fluxos: list[tuple[date, float]] = field(default_factory=list)   # + aporte, − retirada
    validacoes: list[Validacao] = field(default_factory=list)
    custos: dict = field(default_factory=lambda: {"taxas_b3": 0.0, "corretagem": 0.0, "ir_renda_fixa": 0.0, "ir_proventos": 0.0, "ir_vendas": 0.0})

    @property
    def valido(self) -> bool:
        """Sem validação crítica de abrangência integral (look-ahead, duplicidade, divergência, estratégia sem referência)."""
        return not any(v.escopo == "integral" for v in self.validacoes)

    @property
    def situacao(self) -> str:
        if not self.valido:
            return "nao_calculado"
        if any(v.escopo == "patrimonial" for v in self.validacoes):
            return "parcialmente_calculado"
        return "calculado"


class _RendaFixa:
    """Renda fixa a 100% do CDI em lotes (cotas), com IR regressivo por lote no resgate (FIFO)."""

    def __init__(self):
        self.cota = 1.0
        self.lotes: list[dict] = []

    def render(self, taxa: float):
        self.cota *= 1 + taxa

    def aplicar(self, valor: float, d: date):
        if valor > 0:
            self.lotes.append({"data": d, "cotas": valor / self.cota, "custo": valor})

    @property
    def valor(self) -> float:
        return sum(lt["cotas"] for lt in self.lotes) * self.cota

    def resgatar(self, liquido: float, d: date) -> tuple[float, float]:
        """Resgata `liquido` (FIFO). Devolve (líquido obtido, IR pago)."""
        obtido = ir = 0.0
        while self.lotes and liquido - obtido > 1e-9:
            lt = self.lotes[0]
            custo_cota = lt["custo"] / lt["cotas"]
            aliq = aliquota_renda_fixa((d - lt["data"]).days)
            liq_cota = self.cota - max(0.0, self.cota - custo_cota) * aliq
            cotas = min(lt["cotas"], (liquido - obtido) / liq_cota)
            obtido += cotas * liq_cota
            ir += cotas * max(0.0, self.cota - custo_cota) * aliq
            lt["custo"] -= cotas * custo_cota
            lt["cotas"] -= cotas
            if lt["cotas"] <= 1e-12:
                self.lotes.pop(0)
        return obtido, ir

    def ir_latente(self, d: date) -> float:
        return sum(lt["cotas"] * max(0.0, self.cota - lt["custo"] / lt["cotas"]) * aliquota_renda_fixa((d - lt["data"]).days)
                   for lt in self.lotes if lt["cotas"] > 0)


def _hash(base: BaseHistorica, sinais: ProvedorSinais, est: Estrategia, cfg: Configuracao) -> str:
    def norm(o):
        if isinstance(o, date):
            return o.isoformat()
        if hasattr(o, "__dataclass_fields__"):
            return {k: norm(v) for k, v in asdict(o).items()}
        if isinstance(o, dict):
            return {str(norm(k)): norm(v) for k, v in sorted(o.items(), key=lambda kv: str(kv[0]))}
        if isinstance(o, (list, tuple)):
            return [norm(x) for x in o]
        return o
    carga = {"motor": VERSAO_MOTOR, "estrategia": est.chave(), "config": cfg.chave(),
             "base": norm({"pregoes": base.pregoes, "barras": base.barras, "listagens": base.listagens, "proventos": base.proventos,
                           "eventos": base.eventos, "cdi": base.cdi_diario, "ipca": {f"{a}-{m}": v for (a, m), v in base.ipca_mensal.items()},
                           "indices": base.indices}),
             "sinais": norm(sorted(sinais.sinais, key=lambda s: (s.ticker, s.publicado_em, s.data_referencia)))}
    return hashlib.sha256(json.dumps(carga, sort_keys=True, default=str).encode()).hexdigest()


def dias_de_decisao(pregoes: list[date], n: int) -> set[date]:
    por_mes: dict[tuple[int, int], list[date]] = {}
    for p in pregoes:
        por_mes.setdefault((p.year, p.month), []).append(p)
    out = set()
    for ps in por_mes.values():
        ps.sort()
        if n == -1:
            out.add(ps[-1])
        elif 1 <= n <= len(ps):
            out.add(ps[n - 1])
    return out


def _mes_menos(a: int, m: int, k: int) -> tuple[int, int]:
    t = a * 12 + (m - 1) - k
    return t // 12, t % 12 + 1


def fator_ipca(base: BaseHistorica, inicio: date, d: date) -> float | None:
    """IPCA acumulado desde mês(inicio) com tudo o que já estava DIVULGADO na data da decisão: pela data efetiva de
    divulgação quando a base a tem; senão (contingência) até o mês(d)−2. None se faltar um mês necessário."""
    f = 1.0
    a, m = inicio.year, inicio.month
    fim = _mes_menos(d.year, d.month, 2)
    if base.ipca_publicacao:
        conhecidos = [k for k, pub in base.ipca_publicacao.items() if pub <= d]
        fim = max(conhecidos) if conhecidos else _mes_menos(inicio.year, inicio.month, 1)
    while (a, m) <= fim:
        v = base.ipca_mensal.get((a, m))
        if v is None:
            return None
        f *= 1 + v
        a, m = _mes_menos(a, m, -1)
    return f


def executar(base: BaseHistorica, sinais: ProvedorSinais, est: Estrategia, cfg: Configuracao) -> Resultado:
    res = Resultado(est, cfg, VERSAO_MOTOR, _hash(base, sinais, est, cfg))
    p = cfg.params
    taxa = p.taxa_b3_pct / 100
    fixo = max(0.0, p.custo_fixo_por_ordem)
    pregoes = sorted(x for x in base.pregoes if cfg.inicio <= x <= cfg.fim)
    if not pregoes:
        res.validacoes.append(Validacao("critica", "sem_pregoes", None, "Nenhum pregão no período."))
        return res

    repetidas: set = set()

    def val(nivel, codigo, d, msg, t=None):
        # avisos diários repetidos (preço defasado, índice sem nível) entram uma vez por mês e código
        if codigo in ("preco_defasado", "sem_preco_posicao", "indice_sem_nivel"):
            k = (codigo, t, d.year if d else None, d.month if d else None)
            if k in repetidas:
                return
            repetidas.add(k)
        res.validacoes.append(Validacao(nivel, codigo, d, msg, t, ESCOPO.get(codigo) if nivel == "critica" else None))

    for c, nome in est.instrumentos.items():
        if nome not in base.indices:
            if est.tipo == "fixa":
                val("critica", "indice_ausente", None, f"Índice {nome} da classe {c} ausente: a estratégia não é calculada sem presumir rentabilidade.")
            else:
                val("aviso", "instrumento_ausente", None, f"Índice {nome} da classe {c} ausente: o valor da classe fica reservado na renda fixa.")
    vistos: dict[str, object] = {}
    chaves: set = set()
    for pv in base.proventos:
        ch = (pv.ticker, pv.tipo, pv.data_com, pv.valor_por_acao)
        if pv.id in vistos or ch in chaves:
            val("critica", "provento_duplicado", pv.data_com, f"Provento {pv.id} de {pv.ticker} duplicado na base.", pv.ticker)
        vistos[pv.id] = pv
        chaves.add(ch)
    if est.tipo == "indice" and est.indice not in base.indices:
        val("critica", "indice_ausente", None, f"Índice {est.indice} ausente.")
    if not res.valido:
        return res

    rf = _RendaFixa()
    pos: dict[str, dict] = {}                 # ticker -> {qtd, custo}
    idx: dict[tuple[str, str], float] = {}    # (classe, índice) -> unidades
    reservas = {c: 0.0 for c in CLASSES if c != "rf"}
    a_alocar = 0.0
    proventos_reinvestir = 0.0
    direitos: dict[str, dict] = {}            # provento id -> direito registrado na data-com
    pagos: set[str] = set()
    eventos_aplicados: set[int] = set()
    deslistados: set[str] = set()
    pend: list[dict] = []
    creditos_futuros: list[tuple] = []        # (data do crédito, valor, ticker, fração, preço) do leilão de frações
    prejuizo_acoes = 0.0
    ir_prov_mes: dict[tuple[int, int], list] = {}
    vendas_mes: dict[tuple[int, int], float] = {}
    decisao = dias_de_decisao(pregoes, cfg.pregao_do_aporte)
    aportado = retirado = prov_liq = 0.0
    anterior: date | None = None
    ultimo_mes = None

    if cfg.capital_inicial > 0:
        rf.aplicar(cfg.capital_inicial, pregoes[0])
        a_alocar += cfg.capital_inicial
        aportado += cfg.capital_inicial
        res.fluxos.append((pregoes[0], cfg.capital_inicial))

    def preco_atual(t: str, d: date) -> float | None:
        u = base.ultimo_fechamento(t, d)
        if not u:
            return None
        if base.pregoes_entre(u[1], d) > cfg.defasagem_max_pregoes:
            return None
        return u[0]

    def nivel_indice(nome: str, d: date) -> float | None:
        s = base.indices.get(nome, {})
        ds = [x for x in s if x <= d]
        return s[max(ds)] if ds else None

    def valor_posicoes(d: date) -> tuple[dict[str, float], dict[str, str]]:
        vs, tipos = {}, {}
        for t, x in pos.items():
            if x["qtd"] <= 0:
                continue
            u = base.ultimo_fechamento(t, d)
            if u is None:
                val("critica", "sem_preco_posicao", d, f"Posição em {t} sem nenhum preço conhecido.", t)
                continue
            if base.pregoes_entre(u[1], d) > cfg.defasagem_max_pregoes and t not in deslistados:
                val("aviso", "preco_defasado", d, f"{t} avaliado pelo fechamento de {u[1]}.", t)
            vs[t] = x["qtd"] * u[0]
            tipos[t] = base.listagens[t].tipo if t in base.listagens else "acao"
        for (c, nome), un in idx.items():
            lv = nivel_indice(nome, d)
            if lv is None:
                val("critica", "indice_sem_nivel", d, f"Índice {nome} sem nível até {d}.")
                continue
            k = f"IDX:{c}:{nome}"
            vs[k] = un * lv
            tipos[k] = c
        return vs, tipos

    def classes(vs: dict[str, float], tipos: dict[str, str], rf_valor: float) -> dict[str, float]:
        out = {c: 0.0 for c in CLASSES}
        for k, v in vs.items():
            out[tipos[k]] += v
        out["rf"] += rf_valor
        return out

    def creditar(valor: float, d: date, origem: str):
        rf.aplicar(valor, d)

    def debitar(liquido: float, d: date) -> float:
        obtido, ir = rf.resgatar(liquido, d)
        res.custos["ir_renda_fixa"] += ir
        return obtido

    for d in pregoes:
        # 1) renda fixa
        if anterior is not None:
            cdi = base.cdi_diario.get(d)
            if cdi is None:
                if rf.valor > 0:
                    val("critica", "cdi_ausente", d, "CDI do dia ausente com saldo em renda fixa (não é presumido zero).")
                else:
                    val("critica", "cdi_ausente_sem_rf", d, "CDI do dia ausente: só as métricas que dependem do CDI ficam suspensas.")
            else:
                rf.render(cdi)
        fluxo_dia = 0.0

        # 2) execução das ordens decididas no pregão anterior
        if pend:
            for o in pend:
                _executar_ordem(o, d, base, cfg, res, pos, idx, reservas, rf, debitar, nivel_indice, taxa, fixo, val)
            pend = []

        # 3) eventos corporativos (data-ex)
        for i, ev in enumerate(base.eventos):
            if i in eventos_aplicados or ev.data_ex > d or (anterior is not None and ev.data_ex <= anterior):
                continue
            eventos_aplicados.add(i)
            x = pos.get(ev.ticker)
            if not x or x["qtd"] <= 0:
                continue
            nova = x["qtd"] * ev.fator
            inteira = math.floor(nova + 1e-9)
            fracao = nova - inteira
            x["qtd"] = inteira
            res.operacoes.append({"data_decisao": d, "data_execucao": d, "ticker": ev.ticker, "tipo": ev.tipo, "quantidade": inteira,
                                  "preco": None, "valor": 0.0, "taxa": 0.0, "situacao": "executada", "motivo": f"fator {ev.fator}"})
            if fracao > 1e-9 and ev.valor_leilao_fracao is not None:
                creditos_futuros.append((ev.data_credito_leilao or d, fracao * ev.valor_leilao_fracao, ev.ticker, fracao, ev.valor_leilao_fracao))
            elif fracao > 1e-9:
                u = base.ultimo_fechamento(ev.ticker, d)
                val("info", "fracao_estimada", d, f"Fração de {ev.ticker} estimada pelo fechamento (valor do leilão desconhecido).", ev.ticker)
                if u is None:
                    val("critica", "fracao_sem_preco", d, f"Fração de {ev.ticker} sem preço para o leilão.", ev.ticker)
                else:
                    preco_pos = u[0] if u[1] >= ev.data_ex else u[0] / ev.fator
                    v = fracao * preco_pos
                    creditar(v, d, "fracao")
                    res.operacoes.append({"data_decisao": d, "data_execucao": d, "ticker": ev.ticker, "tipo": "leilao_fracao", "quantidade": fracao,
                                          "preco": preco_pos, "valor": r2(v), "taxa": 0.0, "situacao": "executada",
                                          "motivo": "ESTIMATIVA: fração pelo fechamento (valor do leilão desconhecido)."})

        for cf in [c for c in creditos_futuros if c[0] <= d]:
            creditos_futuros.remove(cf)
            creditar(cf[1], d, "fracao")
            res.operacoes.append({"data_decisao": d, "data_execucao": d, "ticker": cf[2], "tipo": "leilao_fracao", "quantidade": cf[3],
                                  "preco": cf[4], "valor": r2(cf[1]), "taxa": 0.0, "situacao": "executada", "motivo": "Valor efetivo do leilão de frações."})

        # 4) deslistagens
        for t, x in list(pos.items()):
            li = base.listagens.get(t)
            if t in deslistados or not li or li.fim is None or d < li.fim or x["qtd"] <= 0:
                continue
            deslistados.add(t)
            if li.valor_saida is None:
                val("critica", "deslistagem_sem_valor", d, f"{t} deslistada sem valor de saída conhecido (não é presumido).", t)
                continue
            v = x["qtd"] * li.valor_saida
            mes = (d.year, d.month)
            vendas_mes[mes] = vendas_mes.get(mes, 0.0) + v
            ganho = v - x["custo"]
            if vendas_mes[mes] > 20000:
                # prejuízo só compensa em meses tributáveis; prejuízo de mês isento não é aproveitado (regra a confirmar)
                if ganho < 0:
                    prejuizo_acoes += -ganho
                    ganho = 0.0
                else:
                    usado = min(prejuizo_acoes, ganho)
                    prejuizo_acoes -= usado
                    ganho -= usado
            ir = ir_venda_acoes(vendas_mes[mes], ganho)
            res.custos["ir_vendas"] += ir
            creditar(v - ir, d, "deslistagem")
            res.operacoes.append({"data_decisao": d, "data_execucao": d, "ticker": t, "tipo": "venda_deslistagem", "quantidade": x["qtd"],
                                  "preco": li.valor_saida, "valor": r2(v), "taxa": 0.0, "ir": r2(ir), "situacao": "executada",
                                  "motivo": li.motivo or "deslistagem"})
            if li.valor_saida == 0:
                val("info", "insolvencia", d, f"{t} saiu por valor zero (perda total registrada).", t)
            x["qtd"] = 0
            x["custo"] = 0.0

        # 5) proventos: pagamento (uma vez por provento, só depois do crédito)
        for pv in base.proventos:
            if pv.id in pagos or pv.id not in direitos or pv.data_pagamento > d:
                continue
            pagos.add(pv.id)
            q = direitos[pv.id]["qtd"]
            bruto = q * pv.valor_por_acao
            mes = (d.year, d.month)
            lista = ir_prov_mes.setdefault(mes, [])
            antes = sum(ir_proventos_do_mes(lista)) if lista else 0.0
            li = base.listagens.get(pv.ticker)
            lista.append((pv.tipo, li.cnpj if li else None, pv.data_pagamento, bruto))
            ir = sum(ir_proventos_do_mes(lista)) - antes
            liq = bruto - ir
            res.custos["ir_proventos"] += ir
            renda = e_renda(pv.tipo)
            res.proventos.append({"id": pv.id, "ticker": pv.ticker, "tipo": pv.tipo, "data_com": pv.data_com, "data_pagamento": d,
                                  "quantidade": q, "bruto": r2(bruto), "ir": r2(ir), "liquido": r2(liq), "renda": renda})
            if renda:
                prov_liq += liq
            if cfg.reinvestir or not renda:
                creditar(liq, d, "provento")
                proventos_reinvestir += liq
            else:
                retirado += liq
                fluxo_dia -= liq
                res.fluxos.append((d, -liq))

        # 6) decisão do mês (aporte depositado hoje; ordens para o pregão seguinte)
        if d in decisao:
            valor_aporte = cfg.aporte_mensal
            if cfg.corrigir_ipca:
                f = fator_ipca(base, cfg.inicio, d)
                if f is None:
                    val("critica", "ipca_ausente", d, "IPCA ausente para corrigir o aporte.")
                    f = 1.0
                valor_aporte = r2(cfg.aporte_mensal * f)
            if valor_aporte > 0:
                rf.aplicar(valor_aporte, d)
                aportado += valor_aporte
                fluxo_dia += valor_aporte
                res.fluxos.append((d, valor_aporte))
            valor = a_alocar + valor_aporte + proventos_reinvestir
            a_alocar = proventos_reinvestir = 0.0
            try:
                ordens, registro = _decidir(est, d, valor, base, sinais, cfg, pos, idx, reservas, rf.valor, valor_posicoes, classes, preco_atual, deslistados)
            except LookAheadError as e:
                val("critica", "look_ahead", d, str(e))
                return res
            res.decisoes.append(registro)
            pend = ordens

        # 7) direito a proventos no fechamento da data-com (posição após as ordens executadas no dia)
        for pv in base.proventos:
            if pv.data_com != d or pv.id in direitos:
                continue
            q = pos.get(pv.ticker, {}).get("qtd", 0)
            if q > 0:
                if pv.anunciado_em > pv.data_com:
                    val("aviso", "provento_anunciado_apos_data_com", d, f"Provento {pv.id} anunciado depois da data-com.", pv.ticker)
                direitos[pv.id] = {"qtd": q}

        # 8) fechamento do dia
        vs, tipos = valor_posicoes(d)
        total = rf.valor + sum(vs.values())
        res.patrimonio.append({"data": d, "total": total, "rf": rf.valor, "rv": sum(vs.values()), "aportado": aportado, "retirado": retirado,
                               "proventos_liquidos": prov_liq, "fluxo": fluxo_dia, "ir_latente_rf": rf.ir_latente(d)})
        mes = (d.year, d.month)
        prox = base.proximo_pregao(d)
        if prox is None or (prox.year, prox.month) != mes or d == pregoes[-1]:
            if ultimo_mes != mes:
                ultimo_mes = mes
                cl = classes(vs, tipos, rf.valor)
                res.fechamentos_mes.append({"data": d, "classes": cl, "valores_rv": {k: v for k, v in vs.items()},
                                            "mercado": {t: base.listagens.get(t) for t in vs if not t.startswith("IDX:")}})
        anterior = d

    # reconstrução da carteira: quantidades refeitas só pelas operações registradas precisam bater com as posições
    refeita: dict[str, float] = {}
    for o in res.operacoes:
        if o["situacao"] == "nao_executada" or o["tipo"] in ("compra_indice", "leilao_fracao"):
            continue
        if o["tipo"] == "compra":
            refeita[o["ticker"]] = refeita.get(o["ticker"], 0) + o["quantidade"]
        elif o["tipo"] in ("desdobramento", "grupamento", "bonificacao"):
            refeita[o["ticker"]] = o["quantidade"]
        elif o["tipo"] == "venda_deslistagem":
            refeita[o["ticker"]] = 0
    for t in set(refeita) | {t for t, x in pos.items() if x["qtd"]}:
        if refeita.get(t, 0) != pos.get(t, {}).get("qtd", 0):
            val("critica", "divergencia_reconstrucao", pregoes[-1], f"{t}: posição {pos.get(t, {}).get('qtd', 0)} ≠ reconstruída {refeita.get(t, 0)}.", t)
    for o in pend:
        val("info", "ordem_apos_fim", o["data_decisao"], f"Ordem de {o.get('ticker') or o.get('indice')} decidida no último pregão não foi executada.")
    return res


def liquidez_referencia(base: BaseHistorica, t: str, d: date, n: int = 20, minimo: int = 10) -> float | None:
    """Média do volume financeiro dos n pregões ANTERIORES a d (conhecida antes da abertura). None se houver menos de
    `minimo` volumes conhecidos (pregão sem barra ou com volume desconhecido não conta)."""
    bs = base.barras.get(t, {})
    vols = [bs[p].volume for p in base.pregoes_antes(d, n) if p in bs and bs[p].volume is not None]
    return sum(vols) / len(vols) if len(vols) >= minimo else None


def _executar_ordem(o, d, base, cfg, res, pos, idx, reservas, rf, debitar, nivel_indice, taxa, fixo, val):
    classe = o["classe"]
    if o["tipo"] == "indice":
        lv = base.indices.get(o["indice"], {}).get(d)
        if lv is None:
            val("aviso", "indice_sem_nivel_execucao", d, f"Índice {o['indice']} sem nível em {d}: valor volta para a reserva.")
            reservas[classe] += o["valor"]
            res.operacoes.append({**_op(o, d), "situacao": "nao_executada", "motivo": "índice sem nível no dia"})
            return
        obtido = debitar(o["valor"], d)
        idx[(classe, o["indice"])] = idx.get((classe, o["indice"]), 0.0) + obtido / lv
        res.operacoes.append({**_op(o, d), "preco": lv, "valor": r2(obtido), "situacao": "executada", "motivo": ""})
        return
    t = o["ticker"]
    orcamento = o["orcamento"]          # dinheiro reservado pela decisão (valor + taxas + custo fixo)
    b = base.barras.get(t, {}).get(d)
    motivo = None
    if not base.listado(t, d):
        motivo = "código não negociável no pregão de execução"
    elif b is None:
        motivo = "sem cotação no pregão de execução"
    preco = None
    if motivo is None:
        preco = b.abertura if cfg.execucao == "abertura" else b.fechamento
        if preco is None:
            motivo = "preço de execução ausente"
        else:
            vol_ref = liquidez_referencia(base, t, d)
            if vol_ref is None:
                motivo = "liquidez de referência desconhecida (menos de 10 volumes conhecidos nos 20 pregões anteriores)"
    q = 0
    if motivo is None:
        q = min(o["quantidade"], math.floor(max(0.0, orcamento - fixo) / (preco * (1 + taxa))))
        limite_vol = cfg.participacao_max_volume_pct / 100 * vol_ref
        if q * preco > limite_vol:
            q = math.floor(limite_vol / preco)
            if q >= 1:
                val("aviso", "liquidez_parcial", d, f"{t}: quantidade limitada a {cfg.participacao_max_volume_pct}% da média de volume dos 20 pregões anteriores.", t)
        if q < 1:
            motivo = "liquidez insuficiente ou orçamento insuficiente ao preço de execução"
    if motivo:
        reservas[classe] += orcamento
        val("aviso", "ordem_nao_executada", d, f"{t}: {motivo}. Valor volta para a reserva de ações.", t)
        res.operacoes.append({**_op(o, d), "situacao": "nao_executada", "motivo": motivo})
        return
    valor = r2(q * preco)
    tx = r2(valor * taxa)
    gasto = valor + tx + fixo
    obtido = debitar(gasto, d)
    if obtido + 0.005 < gasto:
        val("critica", "saldo_insuficiente", d, f"{t}: saldo de renda fixa insuficiente para liquidar a compra.", t)
    x = pos.setdefault(t, {"qtd": 0, "custo": 0.0})
    x["qtd"] += q
    x["custo"] += gasto
    res.custos["taxas_b3"] += tx
    res.custos["corretagem"] += fixo
    sobra = r2(orcamento - gasto)
    if sobra > 0:
        reservas[classe] += sobra
    res.operacoes.append({**_op(o, d), "quantidade": q, "preco": preco, "valor": valor, "taxa": r2(tx + fixo),
                          "situacao": "executada" if q == o["quantidade"] else "parcial", "motivo": ""})


def _op(o, d):
    return {"data_decisao": o["data_decisao"], "data_execucao": d, "ticker": o.get("ticker") or o.get("indice"), "tipo": "compra" if o["tipo"] == "acao" else "compra_indice",
            "quantidade": o.get("quantidade"), "preco": None, "valor": o.get("valor", 0.0), "taxa": 0.0}


def _score(s: Sinal, criterio: str) -> float | None:
    if criterio == "div_estab":
        return None if s.dividend is None or s.stability is None else (s.dividend + s.stability) / 2
    return getattr(s, criterio)


def _passa_minimo(s: Sinal, criterio: str, p: Parametros) -> bool:
    mins = {"werner": [("werner", p.minimo_werner)], "dividend": [("dividend", p.minimo_dividend)], "stability": [("stability", p.minimo_stability)],
            "safety": [("safety", p.minimo_safety)], "div_estab": [("dividend", p.minimo_dividend), ("stability", p.minimo_stability)]}[criterio]
    return all(getattr(s, k) is not None and getattr(s, k) >= m for k, m in mins)


def _decidir(est, d, valor, base, sinais, cfg, pos, idx, reservas, rf_valor, valor_posicoes, classes, preco_atual, deslistados):
    p = cfg.params
    taxa = p.taxa_b3_pct / 100
    fixo = max(0.0, p.custo_fixo_por_ordem)
    registro = {"data": d, "valor": r2(valor), "resultado": "aportar_rf", "motivos": [], "itens": []}
    ordens: list[dict] = []
    if est.tipo == "cdi" or valor <= 0:
        registro["motivos"].append("Aporte mantido em renda fixa.")
        return ordens, registro
    if est.tipo == "indice":
        ordens.append({"tipo": "indice", "classe": "acao", "indice": est.indice, "valor": valor, "data_decisao": d})
        registro["resultado"] = "indice"
        return ordens, registro

    vs, tipos = valor_posicoes(d)
    # o aporte já está na renda fixa: a situação "antes" exclui o valor novo
    atual = classes(vs, tipos, rf_valor - valor)
    destino = destino_por_classe(atual, cfg.metas, valor)
    for c in ("fii", "etf", "bdr") + (("acao",) if est.tipo == "fixa" else ()):
        v = destino.get(c, 0.0)
        if v <= 0.005:
            continue
        nome = est.instrumentos.get(c)
        if nome and nome in base.indices:
            ordens.append({"tipo": "indice", "classe": c, "indice": nome, "valor": v, "data_decisao": d})
        else:
            reservas[c] += v
    if est.tipo == "fixa":
        registro["resultado"] = "fixa"
        return ordens, registro

    disponiveis = {t: s for t, s in sinais.em(d).items() if base.listado(t, d) and t not in deslistados
                   and (base.listagens[t].tipo if t in base.listagens else "acao") == "acao"}
    mercado = {}
    for t in set(disponiveis) | set(vs):
        if t.startswith("IDX:"):
            continue
        li = base.listagens.get(t)
        pr = preco_atual(t, d)
        mercado[t] = Ativo(ticker=t, tipo=li.tipo if li else "acao", cnpj=li.cnpj if li else None, setor=li.setor if li else None,
                           grupo=li.grupo if li else None, preco=pr, cotacao_atual=pr is not None)
    # posições em índice (aproximação teórica de FII/ETF/ações): entram na alocação e na base de renda variável como um
    # "emissor" próprio, com setor e grupo definidos (não são dado faltante)
    for k in vs:
        if k.startswith("IDX:"):
            mercado[k] = Ativo(ticker=k, tipo=tipos[k], cnpj=k, setor=k, grupo=k, preco=1.0, cotacao_atual=True)
    saldo_rf = rf_valor - valor

    if est.tipo == "aporte":
        e = Entrada(valores=vs, tipos=tipos, saldo_rf=saldo_rf, metas=cfg.metas, aporte=valor, mercado=mercado, params=p)
        cands = [Candidato(ticker=t, situacao=s.situacao, werner=s.werner, dividend=s.dividend, stability=s.stability, safety=s.safety,
                           subs_definitivos=s.subs_definitivos, stability_elegivel=s.stability_elegivel, impedimentos=s.impedimentos,
                           grupos=s.grupos) for t, s in sorted(disponiveis.items())]
        sel = selecionar(cands, e, reservas["acao"], {t: s.grupos for t, s in disponiveis.items()})
        reservas["acao"] = sel.sobra_acoes
        for it in sel.itens:
            ordens.append({"tipo": "acao", "classe": "acao", "ticker": it["ticker"], "quantidade": it["quantidade"], "valor": it["valor"],
                           "orcamento": r2(it["valor"] + it["taxa"]), "data_decisao": d})
        registro.update(resultado=sel.resultado, itens=[(i["ticker"], i["quantidade"]) for i in sel.itens],
                        motivos=[f"{t}: {m}" for t, m in sel.excluidos + sel.manuais][:20], orcamento_acoes=sel.orcamento_acoes,
                        flexibilizacao_formacao=_usou_formacao([(i["ticker"], i["valor"]) for i in sel.itens], vs, mercado, p))
        return ordens, registro

    # ranking de um fator: compra o primeiro elegível que cabe nos limites
    acum = min(reservas["acao"], saldo_rf)
    orcamento = r2(destino["acao"] + acum)
    reservas["acao"] = orcamento
    registro["orcamento_acoes"] = orcamento
    filtro = (lambda s: _passa_minimo(s, est.criterio, p)) if est.modo == "isolada" else \
        (lambda s: all(_passa_minimo(s, k, p) for k in ("werner", "dividend", "stability", "safety")))
    ranking = sorted(((t, _score(s, est.criterio), s.werner or 0) for t, s in disponiveis.items()
                      if s.situacao == "definitivo" and not s.impedimentos and filtro(s)),
                     key=lambda x: (-x[1], -x[2], x[0]))
    base_rv = sum(vs.values())
    ent = Entrada(valores=vs, tipos=tipos, saldo_rf=saldo_rf + (valor - destino["acao"]) - acum, metas=cfg.metas,
                  aporte=max(0.0, orcamento - fixo), mercado=mercado, params=p)
    if est.modo == "completa":
        # D-082: na formação, prioriza emissores/setores novos quando houver alternativa elegível
        def agrava(t):
            s_ = disponiveis[t]
            return ajustar_quantidade(Candidato(ticker=t, situacao=s_.situacao, werner=s_.werner, dividend=s_.dividend, stability=s_.stability,
                                                safety=s_.safety, subs_definitivos=s_.subs_definitivos, stability_elegivel=s_.stability_elegivel,
                                                impedimentos=s_.impedimentos, grupos=s_.grupos), ent).formacao_agrava
        ranking.sort(key=lambda x: agrava(x[0]))      # estável: mantém a ordem do ranking dentro de cada grupo
    for t, _sc, _w in ranking:
        m = mercado.get(t)
        if not m or not m.preco:
            registro["motivos"].append(f"{t}: sem cotação atual.")
            continue
        q = math.floor(max(0.0, orcamento - fixo) / (m.preco * (1 + taxa)))
        if est.modo == "completa":
            s = disponiveis[t]
            av = ajustar_quantidade(Candidato(ticker=t, situacao=s.situacao, werner=s.werner, dividend=s.dividend, stability=s.stability, safety=s.safety,
                                              subs_definitivos=s.subs_definitivos, stability_elegivel=s.stability_elegivel, impedimentos=s.impedimentos,
                                              grupos=s.grupos), ent)
            ok, mot, _ = elegibilidade(av, p.confirma_formacao)
            if not ok:
                registro["motivos"].append(f"{t}: {mot}")
                continue
            q = min(q, av.quantidade)
        if q < 1:
            registro["motivos"].append(f"{t}: orçamento insuficiente para 1 ação.")
            continue
        v = r2(q * m.preco)
        excede = _excede_limites(t, v, vs, mercado, base_rv, p)
        if excede:
            registro["motivos"].append(f"{t}: ultrapassaria o limite por {excede}.")
            continue
        ordens.append({"tipo": "acao", "classe": "acao", "ticker": t, "quantidade": q, "valor": v, "orcamento": r2(v + v * taxa + fixo), "data_decisao": d})
        reservas["acao"] = r2(orcamento - (v + v * taxa + fixo))
        registro.update(resultado="um_ativo", itens=[(t, q)], flexibilizacao_formacao=_usou_formacao([(t, v)], vs, mercado, p))
        break
    else:
        registro["motivos"].append("Nenhum ativo elegível: valor de ações fica reservado na renda fixa.")
    return ordens, registro


def _excede_limites(t: str, v: float, vs: dict[str, float], mercado: dict, base_rv: float, p: Parametros) -> str | None:
    """Limites oficiais (ativo, emissor, setor, grupo) depois da compra, só a partir da base mínima de concentração."""
    depois = base_rv + v
    if depois < p.base_minima_concentracao or depois <= 0:
        return None
    m = mercado[t]

    def soma(f):
        return sum(x for k, x in vs.items() if k in mercado and f(mercado[k])) + v
    if (vs.get(t, 0) + v) / depois * 100 > p.limite_ativo_pct:
        return "ativo"
    if m.cnpj and soma(lambda a: a.cnpj == m.cnpj) / depois * 100 > p.limite_emissor_pct:
        return "emissor"
    if m.setor and soma(lambda a: a.setor == m.setor) / depois * 100 > p.limite_setor_pct:
        return "setor"
    if m.grupo and soma(lambda a: a.grupo == m.grupo) / depois * 100 > p.limite_grupo_pct:
        return "grupo"
    return None


def _usou_formacao(compras: list[tuple[str, float]], vs: dict[str, float], mercado: dict, p: Parametros) -> bool:
    """A compra só coube por causa da flexibilização de carteira em formação (premissa D-082)? Registrado em cada decisão."""
    base_rv = sum(vs.values())
    sem_base = replace(p, base_minima_concentracao=0)
    vs2 = dict(vs)
    for t, v in compras:
        if base_rv + v < p.base_minima_concentracao and _excede_limites(t, v, vs2, mercado, base_rv, sem_base):
            return True
        vs2[t] = vs2.get(t, 0) + v
        base_rv += v
    return False


def variar(cfg: Configuracao, **mud) -> Configuracao:
    """Cópia da configuração com mudanças (a configuração oficial nunca é alterada)."""
    pm = {k[2:]: v for k, v in mud.items() if k.startswith("p_")}
    resto = {k: v for k, v in mud.items() if not k.startswith("p_")}
    novo = replace(cfg, **resto)
    if pm:
        novo = replace(novo, params=replace(novo.params, **pm))
    return novo
