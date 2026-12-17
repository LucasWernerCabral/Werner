"""B3 — Séries históricas (COTAHIST), arquivo anual/diário de layout fixo (245 posições por linha).

Layout conforme o documento público "SeriesHistoricas_Layout" da B3 (posições 1-based):
  TIPREG 1-2 ('01' = cotação) · DATA 3-10 (AAAAMMDD) · CODBDI 11-12 · CODNEG 13-24 · TPMERC 25-27 ('010' = à vista)
  NOMRES 28-39 · ESPECI 40-49 · PREABE 57-69 · PREMAX 70-82 · PREMIN 83-95 · PREMED 96-108 · PREULT 109-121
  TOTNEG 148-152 · QUATOT 153-170 · VOLTOT 171-188 · FATCOT 211-217 · CODISI 231-242
Preços e volume têm 2 casas decimais implícitas; preços divididos por FATCOT (cotação por lote de 1 ou 1000).
O layout deve ser conferido com um arquivo real antes de habilitar a fonte (situação "em_avaliacao").
"""
from __future__ import annotations

import io
import zipfile
from datetime import date, datetime
from decimal import Decimal

from ..base import DadoInvalido, Lote
from ..qualidade import TICKER, validar_cotacao

FONTE = "b3_cotahist"
# BDI: 02 lote padrão, 12 fundos imobiliários, 14 certificados/fundos (ETFs costumam estar aqui), 96 fracionário (ignorado)
BDI_ACEITOS = {"02", "12", "14"}


def url_anual(ano: int) -> str:
    return f"https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A{ano}.ZIP"


def _campo(l: str, ini: int, fim: int) -> str:
    return l[ini - 1:fim]


def _preco(l: str, ini: int, fim: int, fator: Decimal) -> Decimal | None:
    bruto = _campo(l, ini, fim).strip()
    if not bruto or not bruto.isdigit():
        return None
    v = Decimal(int(bruto)) / 100 / fator
    return v if v > 0 else None


def linhas_do_arquivo(conteudo: bytes) -> list[str]:
    """Aceita o .ZIP oficial ou o .TXT já extraído (latin-1)."""
    if conteudo[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(conteudo)) as z:
            nomes = [n for n in z.namelist() if n.upper().endswith(".TXT")]
            if len(nomes) != 1:
                raise DadoInvalido("COTAHIST: ZIP sem exatamente um .TXT")
            info = z.getinfo(nomes[0])
            if info.file_size > 2_000_000_000:
                raise DadoInvalido("COTAHIST: arquivo descompactado grande demais")
            conteudo = z.read(nomes[0])
    return conteudo.decode("latin-1").splitlines()


def ler(conteudo: bytes, hoje: date, tickers: set[str] | None = None, lote: Lote | None = None) -> Lote:
    lote = lote or Lote("mercado_cotacoes", ("ticker", "data"))
    for l in linhas_do_arquivo(conteudo):
        if not l.startswith("01"):
            continue  # 00 = cabeçalho, 99 = rodapé
        lote.lidos += 1
        try:
            if len(l) < 245:
                raise DadoInvalido(f"linha com {len(l)} posições (esperado 245)")
            if _campo(l, 25, 27) != "010" or _campo(l, 11, 12) not in BDI_ACEITOS:
                lote.lidos -= 1
                continue
            ticker = _campo(l, 13, 24).strip()
            if not TICKER.match(ticker) or (tickers is not None and ticker not in tickers):
                lote.lidos -= 1
                continue
            fator = Decimal(int(_campo(l, 211, 217) or "1") or 1)
            d = datetime.strptime(_campo(l, 3, 10), "%Y%m%d").date()
            vol = _campo(l, 171, 188).strip()
            r = {
                "ticker": ticker, "data": d,
                "abertura": _preco(l, 57, 69, fator), "maxima": _preco(l, 70, 82, fator), "minima": _preco(l, 83, 95, fator),
                "fechamento": _preco(l, 109, 121, fator),
                "volume_financeiro": Decimal(int(vol)) / 100 if vol.isdigit() else None,
                "quantidade_negociada": int(_campo(l, 153, 170)) if _campo(l, 153, 170).strip().isdigit() else None,
                "negocios": int(_campo(l, 148, 152)) if _campo(l, 148, 152).strip().isdigit() else None,
                "fonte_id": FONTE, "data_referencia": d, "data_publicacao": d, "status_qualidade": "valido",
            }
            validar_cotacao(r, hoje)
            lote.adicionar(r)
        except (DadoInvalido, ValueError) as e:
            lote.rejeitados.append(f"COTAHIST: {e}")
    return lote


def especie_e_isin(conteudo: bytes) -> dict[str, tuple[str, str]]:
    """Ticker → (espécie oficial, ISIN), para o cadastro (ex.: 'UNT N2' identifica units)."""
    out: dict[str, tuple[str, str]] = {}
    for l in linhas_do_arquivo(conteudo):
        if l.startswith("01") and len(l) >= 245 and _campo(l, 25, 27) == "010":
            out[_campo(l, 13, 24).strip()] = (_campo(l, 40, 49).strip(), _campo(l, 231, 242).strip())
    return out
