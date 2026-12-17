"""Utilidades comuns: hash, datas, números, HTTP com retentativas e log sem segredos."""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

USER_AGENT = "werner-invest-coleta/0.9 (+uso pessoal, dados publicos)"
log = logging.getLogger("werner_coleta")


class FonteIndisponivel(Exception):
    """Falha temporária ou definitiva da fonte. A rotina termina sem apagar nada."""


class DadoInvalido(ValueError):
    """Registro recusado na validação (vai para 'rejeitados', nunca para o banco)."""


_SEGREDOS = re.compile(r"(postgres(?:ql)?://[^:\s]+:)[^@\s]+(@)", re.I)


def sem_segredos(texto: str) -> str:
    """Remove senhas de URLs de conexão e o valor de variáveis sensíveis antes de registrar em log."""
    texto = _SEGREDOS.sub(r"\1***\2", texto)
    for nome in ("WERNER_COLETOR_DB_URL",):
        valor = os.environ.get(nome)
        if valor:
            texto = texto.replace(valor, "***")
    return texto


class FiltroSegredos(logging.Filter):
    def filter(self, registro: logging.LogRecord) -> bool:
        registro.msg = sem_segredos(str(registro.msg))
        if registro.args:
            registro.args = tuple(sem_segredos(str(a)) for a in registro.args)
        return True


def configurar_log(nivel: int = logging.INFO) -> None:
    logging.basicConfig(level=nivel, format="%(asctime)s %(levelname)s %(message)s")
    for h in logging.getLogger().handlers:
        h.addFilter(FiltroSegredos())


def hash_conteudo(dados: dict[str, Any]) -> str:
    """SHA-256 do conteúdo de negócio (ordenado), sem campos de controle. Igual = nada mudou."""
    controle = {"coletado_em", "atualizado_em", "versao_registro", "hash_conteudo", "status_qualidade"}
    limpo = {k: (str(v) if isinstance(v, (Decimal, date, datetime)) else v) for k, v in dados.items() if k not in controle}
    return hashlib.sha256(json.dumps(limpo, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()


def decimal_ou_none(texto: str | None) -> Decimal | None:
    """Converte número; vazio, '-', '...', 'X' viram None (ausência nunca é zero)."""
    if texto is None:
        return None
    t = texto.strip()
    if t in {"", "-", "--", "...", "X", "x", "NA", "null"}:
        return None
    try:
        if "," in t:  # formato brasileiro: 1.234,56
            t = t.replace(".", "").replace(",", ".")
        return Decimal(t)
    except InvalidOperation as e:
        raise DadoInvalido(f"número inválido: {texto!r}") from e


def data_br(texto: str) -> date:
    return datetime.strptime(texto.strip(), "%d/%m/%Y").date()


def data_iso(texto: str) -> date:
    return date.fromisoformat(texto.strip()[:10])


def baixar(url: str, tentativas: int = 4, espera: float = 2.0, timeout: int = 60) -> bytes:
    """GET com retentativas exponenciais em falhas temporárias (5xx, 429, rede)."""
    ultimo: Exception | None = None
    for n in range(tentativas):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            ultimo = e
            if e.code not in (429, 500, 502, 503, 504):
                raise FonteIndisponivel(f"{url} respondeu HTTP {e.code}") from e
        except (urllib.error.URLError, TimeoutError) as e:
            ultimo = e
        if n < tentativas - 1:
            time.sleep(espera * (2 ** n))
    raise FonteIndisponivel(f"{url} indisponível após {tentativas} tentativas: {ultimo}")


@dataclass
class Lote:
    """Resultado de uma leitura: registros válidos e motivos dos rejeitados."""
    tabela: str
    chave: tuple[str, ...]
    registros: list[dict[str, Any]] = field(default_factory=list)
    rejeitados: list[str] = field(default_factory=list)
    lidos: int = 0

    def adicionar(self, registro: dict[str, Any]) -> None:
        registro["hash_conteudo"] = hash_conteudo(registro)
        self.registros.append(registro)
