"""CVM — Dados abertos de companhias abertas (CSV, latin-1, separador ';').

Cadastro: cad_cia_aberta.csv (CNPJ_CIA, DENOM_SOCIAL, DENOM_COMERC, SIT, CD_CVM, SETOR_ATIV, SIT_EMISSOR, ...).
DFP/ITR: o arquivo de índice (dfp_cia_aberta_AAAA.csv / itr_cia_aberta_AAAA.csv) traz DT_RECEB por
CNPJ_CIA + DT_REFER + VERSAO; os demonstrativos (..._BPA_con_, _BPP_, _DRE_, _DFC_MI_, ... ; con = consolidado,
ind = individual) trazem CD_CONTA, DS_CONTA, VL_CONTA, ESCALA_MOEDA, ORDEM_EXERC, DT_INI_EXERC, DT_FIM_EXERC.
Todas as versões (reapresentações) são preservadas; DT_RECEB define o que era público em cada data (sem look-ahead).
"""
from __future__ import annotations

import csv
import io
import re
import zipfile
from datetime import date

from ..base import DadoInvalido, Lote, data_iso, decimal_ou_none
from ..qualidade import validar_fundamento


def url_cadastro() -> str:
    return "https://dados.cvm.gov.br/dados/CIA_ABERTA/CAD/DADOS/cad_cia_aberta.csv"


def url_documento(doc: str, ano: int) -> str:
    d = doc.lower()
    return f"https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/{doc.upper()}/DADOS/{d}_cia_aberta_{ano}.zip"


def _csv(texto: bytes) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(texto.decode("latin-1")), delimiter=";"))


def so_digitos_cnpj(v: str) -> str:
    c = re.sub(r"[^0-9A-Za-z]", "", v).upper()
    if not re.match(r"^[0-9A-Z]{12}[0-9]{2}$", c):
        raise DadoInvalido(f"CNPJ inválido {v!r}")
    return c


def ler_cadastro(conteudo: bytes, hoje: date, lote: Lote | None = None) -> Lote:
    lote = lote or Lote("mercado_emissores", ("cnpj",))
    for l in _csv(conteudo):
        lote.lidos += 1
        try:
            if (l.get("SIT") or "").strip().upper() == "CANCELADA":
                lote.lidos -= 1
                continue
            r = {"cnpj": so_digitos_cnpj(l["CNPJ_CIA"]), "codigo_cvm": (l.get("CD_CVM") or "").strip() or None,
                 "razao_social": l["DENOM_SOCIAL"].strip(), "nome_pregao": (l.get("DENOM_COMERC") or "").strip() or None,
                 "setor": (l.get("SETOR_ATIV") or "").strip() or None, "situacao_registro": (l.get("SIT") or "").strip() or None,
                 "situacao_emissor": (l.get("SIT_EMISSOR") or "").strip() or None,
                 "fonte_id": "cvm_cad", "data_referencia": hoje, "data_publicacao": None, "status_qualidade": "valido"}
            lote.adicionar(r)
        except (DadoInvalido, KeyError) as e:
            lote.rejeitados.append(f"CVM cadastro: {e}")
    return lote


def ler_documento_zip(conteudo: bytes, doc: str, cnpjs: set[str] | None = None, lote: Lote | None = None) -> Lote:
    """Lê o ZIP anual de DFP ou ITR e devolve as contas de todos os demonstrativos, com a data de publicação."""
    doc = doc.upper()
    lote = lote or Lote("mercado_fundamentos", ("cnpj", "documento", "data_referencia", "versao_documento", "consolidado", "conta", "ordem_exercicio"))
    with zipfile.ZipFile(io.BytesIO(conteudo)) as z:
        if sum(i.file_size for i in z.infolist()) > 3_000_000_000:
            raise DadoInvalido("ZIP da CVM grande demais")
        indice = next((n for n in z.namelist() if re.fullmatch(rf"{doc.lower()}_cia_aberta_\d{{4}}\.csv", n)), None)
        if not indice:
            raise DadoInvalido(f"{doc}: arquivo de índice não encontrado no ZIP")
        recebido = {(so_digitos_cnpj(l["CNPJ_CIA"]), l["DT_REFER"], l["VERSAO"]): l["DT_RECEB"] for l in _csv(z.read(indice))}
        for nome in z.namelist():
            m = re.fullmatch(rf"{doc.lower()}_cia_aberta_([A-Z_]+)_(con|ind)_\d{{4}}\.csv", nome)
            if not m:
                continue
            consolidado = m.group(2) == "con"
            for l in _csv(z.read(nome)):
                lote.lidos += 1
                try:
                    cnpj = so_digitos_cnpj(l["CNPJ_CIA"])
                    if cnpjs is not None and cnpj not in cnpjs:
                        lote.lidos -= 1
                        continue
                    receb = recebido.get((cnpj, l["DT_REFER"], l["VERSAO"]))
                    if not receb:
                        raise DadoInvalido(f"{cnpj} {l['DT_REFER']} v{l['VERSAO']}: sem data de recebimento no índice")
                    r = {"cnpj": cnpj, "documento": doc, "data_referencia": data_iso(l["DT_REFER"]),
                         "versao_documento": int(l["VERSAO"]), "consolidado": consolidado, "conta": l["CD_CONTA"].strip(),
                         "descricao_conta": l["DS_CONTA"].strip()[:300],
                         "inicio_periodo": data_iso(l["DT_INI_EXERC"]) if l.get("DT_INI_EXERC") else None,
                         "valor": decimal_ou_none(l.get("VL_CONTA")), "escala": (l.get("ESCALA_MOEDA") or "").strip().upper(),
                         "ordem_exercicio": (l.get("ORDEM_EXERC") or "").strip().upper(), "fonte_id": f"cvm_{doc.lower()}",
                         "data_publicacao": data_iso(receb), "status_qualidade": "valido" if l.get("VL_CONTA", "").strip() else "incompleto"}
                    validar_fundamento(r)
                    lote.adicionar(r)
                except (DadoInvalido, KeyError, ValueError) as e:
                    lote.rejeitados.append(f"CVM {doc}: {e}")
    return lote


def ler_composicao_capital_zip(conteudo: bytes, doc: str, cnpjs: set[str] | None = None) -> Lote:
    """Composição do capital ({doc}_cia_aberta_composicao_capital_AAAA.csv): quantidade de ações por espécie e em
    tesouraria, com a data de publicação do índice (sem look-ahead). Usada no Score (P/L, P/VP, valor de mercado, payout)."""
    doc = doc.upper()
    lote = Lote("mercado_composicao_capital", ("cnpj", "documento", "data_referencia", "versao_documento"))
    with zipfile.ZipFile(io.BytesIO(conteudo)) as z:
        nomes = z.namelist()
        indice = next((n for n in nomes if re.fullmatch(rf"{doc.lower()}_cia_aberta_\d{{4}}\.csv", n)), None)
        arq = next((n for n in nomes if re.fullmatch(rf"{doc.lower()}_cia_aberta_composicao_capital_\d{{4}}\.csv", n)), None)
        if not indice or not arq:
            raise DadoInvalido(f"{doc}: índice ou composição do capital não encontrados no ZIP")
        recebido = {(so_digitos_cnpj(l["CNPJ_CIA"]), l["DT_REFER"], l["VERSAO"]): l["DT_RECEB"] for l in _csv(z.read(indice))}
        for l in _csv(z.read(arq)):
            lote.lidos += 1
            try:
                cnpj = so_digitos_cnpj(l["CNPJ_CIA"])
                if cnpjs is not None and cnpj not in cnpjs:
                    lote.lidos -= 1
                    continue
                receb = recebido.get((cnpj, l["DT_REFER"], l["VERSAO"]))
                if not receb:
                    raise DadoInvalido(f"{cnpj} {l['DT_REFER']} v{l['VERSAO']}: sem data de recebimento no índice")
                on, pn = decimal_ou_none(l.get("QT_ACAO_ORDIN_CAP_INTEGR")), decimal_ou_none(l.get("QT_ACAO_PREF_CAP_INTEGR"))
                total = decimal_ou_none(l.get("QT_ACAO_TOTAL_CAP_INTEGR"))
                tes = decimal_ou_none(l.get("QT_ACAO_TOTAL_TESOURO"))
                tes_on, tes_pn = decimal_ou_none(l.get("QT_ACAO_ORDIN_TESOURO")), decimal_ou_none(l.get("QT_ACAO_PREF_TESOURO"))
                if total is not None and on is not None and pn is not None and on + pn != total:
                    raise DadoInvalido(f"{cnpj} {l['DT_REFER']}: ON + PN diferente do total")
                if total is not None and tes is not None and tes > total:
                    raise DadoInvalido(f"{cnpj} {l['DT_REFER']}: tesouraria maior que o total")
                lote.adicionar({"cnpj": cnpj, "documento": doc, "data_referencia": data_iso(l["DT_REFER"]), "versao_documento": int(l["VERSAO"]),
                                "acoes_ordinarias": on, "acoes_preferenciais": pn, "acoes_total": total, "tesouraria_total": tes,
                                "tesouraria_ordinarias": tes_on, "tesouraria_preferenciais": tes_pn,
                                "fonte_id": f"cvm_{doc.lower()}", "data_publicacao": data_iso(receb),
                                "status_qualidade": "valido" if total else "incompleto"})
            except (DadoInvalido, KeyError, ValueError) as e:
                lote.rejeitados.append(f"CVM {doc} composição do capital: {e}")
    return lote
