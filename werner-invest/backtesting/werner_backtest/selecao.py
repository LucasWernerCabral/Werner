"""Seleção do Aporte Inteligente (aporte-v1) em Python, para o backtesting.

Reproduz as regras de src/lib/compatibilidade.ts + src/lib/aporteInteligente.ts (app em TypeScript). A paridade é
conferida por casos-ouro compartilhados (tests/paridade/*.json) que os DOIS motores precisam reproduzir.
Arredondamento igual ao do app (Math.round em centavos: meio arredonda para cima).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from functools import cmp_to_key

CLASSES = ("acao", "fii", "etf", "bdr", "rf")


def r2(v: float) -> float:
    return math.floor(v * 100 + 0.5) / 100


@dataclass(frozen=True)
class Parametros:
    limite_ativo_pct: float = 15
    limite_emissor_pct: float = 20
    limite_setor_pct: float = 30
    limite_grupo_pct: float = 25
    minimo_werner: float = 80
    minimo_safety: float = 80
    minimo_stability: float = 70
    minimo_dividend: float = 70
    base_minima_concentracao: float = 10000
    limite_aumento_vol_relativo_pct: float = 10
    taxa_b3_pct: float = 0.03
    tolerancia_classe: float = 5
    ativos_maximo: int = 2
    beneficio_minimo_hhi_pct: float = 10
    custo_fixo_por_ordem: float = 0
    limite_candidatos: int = 40
    confirma_formacao: bool = False


@dataclass(frozen=True)
class Candidato:
    ticker: str
    situacao: str = "definitivo"            # definitivo | provisorio | em_conferencia | nao_calculado
    werner: float | None = None
    dividend: float | None = None
    stability: float | None = None
    safety: float | None = None
    subs_definitivos: bool = True
    stability_elegivel: bool = True
    impedimentos: tuple[str, ...] = ()
    grupos: tuple[str, ...] = ()


@dataclass(frozen=True)
class Ativo:
    ticker: str
    tipo: str = "acao"
    cnpj: str | None = None
    setor: str | None = None
    grupo: str | None = None
    preco: float | None = None
    cotacao_atual: bool = True


@dataclass
class Avaliacao:
    ticker: str
    classificacao: str = "nao_avaliado"
    ambiente: str = "nao_avaliado"
    motivos: list[str] = field(default_factory=list)
    ressalvas: list[str] = field(default_factory=list)
    bloqueios: list[str] = field(default_factory=list)
    tipos: list[str] = field(default_factory=list)
    inviavel: str | None = None
    formacao: bool = False
    formacao_agrava: bool = False
    bloqueio_so_quantidade: bool = False
    cotacao_atual: bool = True
    quantidade: int = 0
    preco: float = 0
    valor: float = 0
    taxa: float = 0
    werner: float | None = None
    safety: float | None = None
    antes_emissor: float = 0
    hhi_depois: float = 0
    dist_depois: float | None = None


@dataclass
class Entrada:
    """Carteira (valores atuais por código), saldo de renda fixa (sem a reserva), metas e aporte disponível."""
    valores: dict[str, float]
    tipos: dict[str, str]
    saldo_rf: float
    metas: dict[str, float]
    aporte: float
    mercado: dict[str, Ativo]
    params: Parametros


def _classe(tipo: str) -> str:
    return tipo


def _pct(v: float, b: float) -> float:
    return r2(v / b * 100) if b > 0 else 0


def _agrupa(vs: dict[str, float], chave) -> dict[str, float]:
    out: dict[str, float] = {}
    for t, v in vs.items():
        k = chave(t)
        if k:
            out[k] = out.get(k, 0) + v
    return out


def _emissor(m: dict[str, Ativo], t: str) -> str:
    a = m.get(t)
    return f"cnpj:{a.cnpj}" if a and a.cnpj else f"ticker:{t}"


def _classes(e: Entrada, vs: dict[str, float], rf: float) -> dict[str, float]:
    por = {c: 0.0 for c in CLASSES}
    por["rf"] = rf
    for t, v in vs.items():
        por[_classe(e.mercado[t].tipo if t in e.mercado else e.tipos.get(t, "acao"))] += v
    tot = sum(por.values())
    return {k: _pct(v, tot) for k, v in por.items()}


def _dist(c: dict[str, float], metas: dict[str, float]) -> float:
    return r2(sum(abs(c[k] - metas.get(k, 0)) for k in c) / 2)


def avaliar(c: Candidato, e: Entrada) -> Avaliacao:
    """Equivalente a avaliarCandidato (sem séries de preço: correlação e volatilidade ficam sem cálculo)."""
    p = e.params
    m = e.mercado.get(c.ticker)
    res = Avaliacao(ticker=c.ticker, werner=c.werner, safety=c.safety, cotacao_atual=bool(m and m.cotacao_atual))
    if c.situacao == "nao_calculado" or c.werner is None:
        res.motivos.append("Werner Score não calculado.")
        return res
    if c.situacao == "em_conferencia":
        res.ambiente = "conferencia"
        return res
    if not m or not m.preco:
        res.motivos.append("Sem cotação válida.")
        return res

    def ressalva(tipo: str, msg: str):
        res.ressalvas.append(msg)
        if tipo not in res.tipos:
            res.tipos.append(tipo)

    if c.impedimentos:
        res.bloqueios.append("Impedimento grave: " + " ".join(c.impedimentos))
    preliminar = c.situacao != "definitivo" or not c.subs_definitivos
    res.ambiente = "preliminar" if preliminar else "completa"
    for nome, v, mn in (("Werner", c.werner, p.minimo_werner), ("Safety", c.safety, p.minimo_safety),
                        ("Stability", c.stability, p.minimo_stability), ("Dividend", c.dividend, p.minimo_dividend)):
        if v is None:
            res.motivos.append(f"{nome} sem pontuação.")
        elif v < mn:
            res.bloqueios.append(f"{nome} Score {v} abaixo do mínimo ({mn}).")
    if not c.stability_elegivel and c.subs_definitivos:
        ressalva("liquidez", "Stability fora do ranking (liquidez).")

    taxa = p.taxa_b3_pct / 100
    preco = m.preco
    qtd = math.floor(e.aporte / (preco * (1 + taxa)))
    valor = r2(qtd * preco)
    res.quantidade, res.preco, res.valor, res.taxa = qtd, preco, valor, r2(valor * taxa)
    sobra = r2(e.aporte - valor - res.taxa)
    if qtd == 0:
        res.inviavel = "O aporte não compra uma unidade a esta cotação."

    depois = dict(e.valores)
    depois[c.ticker] = depois.get(c.ticker, 0) + valor
    rv_a = {t: v for t, v in e.valores.items() if _classe(e.mercado[t].tipo if t in e.mercado else e.tipos.get(t, "acao")) != "rf"}
    rv_d = {t: v for t, v in depois.items() if _classe(e.mercado[t].tipo if t in e.mercado else e.tipos.get(t, "acao")) != "rf"}
    base_a, base_d = sum(rv_a.values()), sum(rv_d.values())
    emissor = lambda t: _emissor(e.mercado, t)  # noqa: E731
    setor = lambda t: e.mercado[t].setor if t in e.mercado else None  # noqa: E731
    grupo = lambda t: e.mercado[t].grupo if t in e.mercado else None  # noqa: E731

    def pesos(rv, b):
        return {
            "ativo": _pct(rv.get(c.ticker, 0), b),
            "emissor": _pct(_agrupa(rv, emissor).get(emissor(c.ticker), 0), b),
            "setor": _pct(_agrupa(rv, setor).get(setor(c.ticker), 0), b) if setor(c.ticker) else None,
            "grupo": _pct(_agrupa(rv, grupo).get(grupo(c.ticker), 0), b) if grupo(c.ticker) else None,
        }
    antes, dep = pesos(rv_a, base_a), pesos(rv_d, base_d)
    res.antes_emissor = antes["emissor"]
    rf_depois = e.saldo_rf + (sobra if sobra > 0 else 0)
    c_a, c_d = _classes(e, e.valores, e.saldo_rf), _classes(e, depois, rf_depois)
    dist_a, dist_d = _dist(c_a, e.metas), _dist(c_d, e.metas)
    res.dist_depois = dist_d
    hhi = lambda rv, b: r2(sum(((v / b) ** 2 if b else 0) for v in _agrupa(rv, emissor).values()) * 10000)  # noqa: E731
    res.hhi_depois = hhi(rv_d, base_d)

    qtd_blo = 0
    blo_antes = 0
    if qtd > 0:
        em_formacao = base_d < p.base_minima_concentracao
        blo_antes = len(res.bloqueios)

        def checar(nome, a, d, lim):
            nonlocal qtd_blo
            if a is None or d is None or d <= a:
                return
            if d > lim:
                agrava = a > lim and base_a > 0
                msg = f"{nome} {a}% → {d}% (limite {lim}%)."
                if em_formacao:
                    ressalva("formacao", msg + " Carteira em formação.")
                    res.formacao = True
                    if agrava:
                        res.formacao_agrava = True
                else:
                    res.bloqueios.append(msg)
                    if not agrava:
                        qtd_blo += 1
        checar("Ativo", antes["ativo"], dep["ativo"], p.limite_ativo_pct)
        checar("Emissor", antes["emissor"], dep["emissor"], p.limite_emissor_pct)
        checar("Setor", antes["setor"], dep["setor"], p.limite_setor_pct)
        checar("Grupo", antes["grupo"], dep["grupo"], p.limite_grupo_pct)
        tem_outros = any(t != c.ticker for t in rv_a)
        if dep["setor"] is None:
            ressalva("sem_setor", "Setor não informado.") if tem_outros else res.motivos.append("Setor não informado.")
        if dep["grupo"] is None:
            ressalva("sem_grupo", "Grupo não identificado.") if tem_outros else res.motivos.append("Grupo não identificado.")
        if not m.cnpj:
            ressalva("sem_cnpj", "Emissor sem CNPJ.")
        if tem_outros and dep["grupo"] is not None and [t for t in rv_a if t != c.ticker and not grupo(t)]:
            ressalva("sem_grupo", "Grupo não identificado de outro ativo.")
        k = _classe(m.tipo)
        meta = e.metas.get(k, 0)
        if c_d[k] > c_a[k] and c_a[k] > meta + p.tolerancia_classe:
            res.bloqueios.append("Classe já acima da meta.")
        elif c_d[k] > meta + p.tolerancia_classe and c_d[k] > c_a[k]:
            ressalva("alocacao", "Classe passaria da meta.")
        if dist_d > dist_a:
            ressalva("alocacao", "Afasta da alocação-alvo.")
    if rv_a:
        res.motivos.append("Correlação não calculada (sem séries).")
    else:
        res.motivos.append("Carteira de renda variável vazia.")

    res.bloqueio_so_quantidade = qtd_blo > 0 and blo_antes == 0 and len(res.bloqueios) == qtd_blo
    res.classificacao = "incompativel" if res.bloqueios else "ressalvas" if res.ressalvas else "compativel"
    return res


def ajustar_quantidade(c: Candidato, e: Entrada) -> Avaliacao:
    r = avaliar(c, e)
    if not r.bloqueio_so_quantidade or r.quantidade <= 1:
        return r
    custo_un = r.preco * (1 + e.params.taxa_b3_pct / 100)
    lo, hi, melhor = 1, r.quantidade - 1, None
    while lo <= hi:
        q = (lo + hi) >> 1
        t = avaliar(c, Entrada(**{**e.__dict__, "aporte": q * custo_un + 0.001}))
        if t.classificacao != "incompativel":
            melhor, lo = t, q + 1
        else:
            hi = q - 1
    if not melhor:
        return r
    melhor.motivos.insert(0, f"Quantidade limitada a {melhor.quantidade} un. para respeitar os limites.")
    return melhor


def elegibilidade(r: Avaliacao, confirma: bool) -> tuple[bool, str, str]:
    """(ok, motivo, destino) — destino: 'excluido' | 'manual' | 'pendente'."""
    if r.classificacao == "incompativel":
        return False, "Incompatível.", "excluido"
    if r.ambiente == "preliminar":
        return False, "Score provisório.", "excluido"
    if r.ambiente != "completa":
        return False, "Não avaliado.", "excluido"
    if not r.cotacao_atual:
        return False, "Cotação desatualizada.", "excluido"
    if r.inviavel:
        return False, r.inviavel, "excluido"
    t = r.tipos
    if "reserva" in t:
        return False, "Reserva abaixo da meta.", "excluido"
    if "liquidez" in t:
        return False, "Baixa liquidez.", "excluido"
    if "sem_cnpj" in t:
        return False, "Sem CNPJ.", "excluido"
    if "correlacao" in t:
        return False, "Correlação elevada.", "manual"
    if "sem_grupo" in t or "sem_setor" in t:
        return False, "Grupo ou setor desconhecido.", "manual"
    if "alocacao" in t or "volatilidade" in t:
        return False, "Alocação ou volatilidade.", "manual"
    if "formacao" in t and not confirma:
        return False, "Carteira em formação: exige confirmação.", "pendente"
    return True, "", ""


def _comparar(grupos: dict[str, tuple[str, ...]]):
    def cmp(a: Avaliacao, b: Avaliacao) -> int:
        inf = math.inf
        termos = [
            (0 if "dividendos_estabilidade" in grupos.get(a.ticker, ()) else 1) - (0 if "dividendos_estabilidade" in grupos.get(b.ticker, ()) else 1),
            (a.dist_depois if a.dist_depois is not None else inf) - (b.dist_depois if b.dist_depois is not None else inf),
            a.hhi_depois - b.hhi_depois,
            (0 if a.antes_emissor == 0 else 1) - (0 if b.antes_emissor == 0 else 1),
            (b.werner if b.werner is not None else -1) - (a.werner if a.werner is not None else -1),
            (b.safety if b.safety is not None else -1) - (a.safety if a.safety is not None else -1),
            0,  # volatilidade: sem séries neste motor de seleção (inf − inf no app = ignorado)
            (a.taxa / a.valor if a.valor > 0 else inf) - (b.taxa / b.valor if b.valor > 0 else inf),
        ]
        for x in termos:
            if x and not (isinstance(x, float) and math.isnan(x)):
                return -1 if x < 0 else 1
        return -1 if a.ticker < b.ticker else (1 if a.ticker > b.ticker else 0)
    return cmp


def _concentracao(valores_rv: dict[str, float], compras: list[tuple[str, float]], m: dict[str, Ativo]):
    vs = dict(valores_rv)
    for t, v in compras:
        vs[t] = vs.get(t, 0) + v
    base = sum(vs.values())
    em = _agrupa(vs, lambda t: _emissor(m, t))
    se = _agrupa(vs, lambda t: m[t].setor if t in m else None)
    gr = _agrupa(vs, lambda t: m[t].grupo if t in m else None)
    pct = lambda v: (v / base * 100) if base > 0 else 0  # noqa: E731
    do_comprado = lambda f: max([0.0] + [f(t) for t, _ in compras])  # noqa: E731
    return {
        "base": base,
        "hhi": r2(sum((pct(v) / 100) ** 2 for v in em.values()) * 10000),
        "max_emissor_geral": max([0.0] + [pct(v) for v in em.values()]),
        "ativo": do_comprado(lambda t: pct(vs.get(t, 0))),
        "emissor": do_comprado(lambda t: pct(em.get(_emissor(m, t), 0))),
        "setor": do_comprado(lambda t: pct(se.get(m[t].setor, 0)) if m[t].setor else 0),
        "grupo": do_comprado(lambda t: pct(gr.get(m[t].grupo, 0)) if m[t].grupo else 0),
    }


@dataclass
class ResultadoSelecao:
    resultado: str                       # um_ativo | dois_ativos | aportar_rf
    orcamento_acoes: float
    itens: list[dict]
    excluidos: list[tuple[str, str]]
    manuais: list[tuple[str, str]]
    destino: dict[str, float]
    sobra_acoes: float


def destino_por_classe(atual: dict[str, float], metas: dict[str, float], valor: float) -> dict[str, float]:
    total_depois = sum(atual.values()) + valor
    falta = {c: max(0.0, metas.get(c, 0) / 100 * total_depois - atual[c]) for c in CLASSES}
    soma = sum(falta.values())
    if soma >= valor:
        return {c: (valor * falta[c] / soma if soma > 0 else 0) for c in CLASSES}
    return {c: falta[c] + (valor - soma) * metas.get(c, 0) / 100 for c in CLASSES}


def selecionar(candidatos: list[Candidato], e: Entrada, reserva_acoes: float, grupos: dict[str, tuple[str, ...]]) -> ResultadoSelecao:
    """Etapas 2 a 4 do Aporte Inteligente (a validação financeira da etapa 1 fica no motor)."""
    p = e.params
    taxa = p.taxa_b3_pct / 100
    fixo = max(0.0, p.custo_fixo_por_ordem)
    valor = e.aporte
    atual = {c: 0.0 for c in CLASSES}
    for t, v in e.valores.items():
        atual[_classe(e.mercado[t].tipo if t in e.mercado else e.tipos.get(t, "acao"))] += v
    atual["rf"] += e.saldo_rf
    destino = destino_por_classe(atual, e.metas, valor)
    acum = min(reserva_acoes, e.saldo_rf)
    orcamento = r2(destino["acao"] + acum)
    pct_classes = lambda d: {k: _pct(v, sum(d.values())) for k, v in d.items()}  # noqa: E731
    excl: list[tuple[str, str]] = []
    man: list[tuple[str, str]] = []
    compras: list[dict] = []
    if orcamento - fixo > 0.005:
        # parte do aporte que fica na renda fixa (RF e reservas de FII/ETF/BDR) entra no "depois" (D-084)
        resto_rf = valor - destino["acao"]
        ent = Entrada(e.valores, e.tipos, e.saldo_rf + resto_rf - acum, e.metas, orcamento - fixo, e.mercado, p)
        ordem = sorted([c for c in candidatos if c.ticker in e.mercado and e.mercado[c.ticker].tipo == "acao"],
                       key=lambda c: -(c.werner if c.werner is not None else -1))[: p.limite_candidatos]
        avaliados = [ajustar_quantidade(c, ent) for c in ordem]
        eleg = []
        for r in avaliados:
            ok, motivo, destino_r = elegibilidade(r, p.confirma_formacao)
            if ok:
                eleg.append(r)
            elif destino_r == "manual":
                man.append((r.ticker, motivo))
            else:
                excl.append((r.ticker, motivo))
        sem_agravar = [r for r in eleg if not r.formacao_agrava]
        finais = sem_agravar or eleg
        finais.sort(key=cmp_to_key(_comparar(grupos)))
        valores_rv = {t: v for t, v in e.valores.items() if (e.mercado[t].tipo if t in e.mercado else e.tipos.get(t, "acao")) != "rf"}

        def item(r: Avaliacao, q: int) -> dict:
            v = r2(q * r.preco)
            return {"ticker": r.ticker, "quantidade": q, "preco": r.preco, "valor": v, "taxa": r2(v * taxa + fixo)}

        def dist_acoes(inv: float) -> float:
            d = dict(atual)
            d["acao"] += inv
            d["rf"] += valor - inv
            return _dist(pct_classes(d), e.metas)

        if finais:
            compras = [item(finais[0], finais[0].quantidade)]
            um = _concentracao(valores_rv, [(compras[0]["ticker"], compras[0]["valor"])], e.mercado)
            if p.ativos_maximo >= 2:
                melhor = None
                top = finais[:5]
                for i in range(len(top)):
                    for j in range(i + 1, len(top)):
                        a, b = top[i], top[j]
                        ca, cb = e.mercado[a.ticker].cnpj, e.mercado[b.ticker].cnpj
                        if ca and ca == cb:
                            continue
                        disp = orcamento - 2 * fixo
                        qa = math.floor(disp / 2 / (a.preco * (1 + taxa)))
                        qb = math.floor((disp - qa * a.preco * (1 + taxa)) / (b.preco * (1 + taxa)))
                        if qa < 1 or qb < 1:
                            continue
                        par = [item(a, qa), item(b, qb)]
                        cc = _concentracao(valores_rv, [(x["ticker"], x["valor"]) for x in par], e.mercado)
                        if cc["base"] >= p.base_minima_concentracao and (cc["ativo"] > p.limite_ativo_pct or cc["emissor"] > p.limite_emissor_pct
                                                                         or cc["setor"] > p.limite_setor_pct or cc["grupo"] > p.limite_grupo_pct):
                            continue
                        if dist_acoes(par[0]["valor"] + par[1]["valor"]) > dist_acoes(compras[0]["valor"]) + 0.05:
                            continue
                        if melhor is None or cc["hhi"] < melhor[1]:
                            melhor = (par, cc["hhi"])
                if melhor and melhor[1] <= um["hhi"] * (1 - p.beneficio_minimo_hhi_pct / 100):
                    compras = melhor[0]
    gasto = r2(sum(x["valor"] + x["taxa"] for x in compras))
    return ResultadoSelecao(
        resultado="dois_ativos" if len(compras) == 2 else "um_ativo" if compras else "aportar_rf",
        orcamento_acoes=orcamento, itens=compras, excluidos=excl, manuais=man,
        destino={k: r2(v) for k, v in destino.items()}, sobra_acoes=r2(max(0.0, orcamento - gasto)),
    )
