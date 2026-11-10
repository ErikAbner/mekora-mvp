#!/usr/bin/env python3
"""Um link de entrada gravado DIRETO no banco, sem passar pelo pedido.

POR QUE ISTO EXISTE: `/entrar/pedir` tem limite de cinco pedidos a cada dez
minutos por e-mail — que existe para o campo aberto na internet não virar
máquina de incomodar, e está certo. Em desenvolvimento ele vira uma parede: quem
está olhando o produto pede link, o link serve uma vez, e na sexta vez em dez
minutos o `ver.sh` responde "não saiu link" e não há mais como entrar.

Aqui a chave é ESCRITA no banco. O limite continua valendo para a rota — este
script não passa por ela. É seguro porque só roda em quem já tem o arquivo do
banco na mão: quem chegou aqui já pode ler tudo de qualquer jeito.

    uso:  MEKORA_PROVA=.ver MEKORA_EMAIL=erik@mekora.local python3 scripts/chave-local.py

Imprime o token. Nada mais vai para a saída — ele é uma credencial.
"""
from __future__ import annotations

import hashlib
import os
import secrets
import sqlite3
import sys
from datetime import datetime, timedelta
from pathlib import Path

EMAIL_PEDIDO = os.environ.get("MEKORA_EMAIL", "erik@mekora.local")
if os.environ.get("MEKORA_STORAGE"):
    # No Docker, inclusive no iniciador do Windows, o banco mora diretamente
    # no volume persistente. Fora dele, a bancada continua usando `.ver`.
    BANCO = Path(os.environ["MEKORA_STORAGE"]) / "kindle_tool.db"
else:
    RAIZ = Path(os.environ.get("MEKORA_PROVA", ".ver"))
    BANCO = RAIZ / "storage" / "kindle_tool.db"

# Um dia, e não os quinze minutos da rota. O link de produção é curto porque
# viaja por e-mail e pode ser lido por quem não devia; este fica na máquina de
# quem o gerou, e quinze minutos obrigariam a rodar o script a cada olhada.
VALIDADE = timedelta(days=1)

if not BANCO.exists():
    print(f"banco não encontrado em {BANCO}", file=sys.stderr)
    raise SystemExit(1)

c = sqlite3.connect(BANCO)
c.execute("PRAGMA foreign_keys = ON")


def _tabela_tem_coluna(tabela: str, coluna: str) -> bool:
    tabelas = {
        linha[0]
        for linha in c.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    }
    if tabela not in tabelas:
        return False
    return coluna in {linha[1] for linha in c.execute(f"PRAGMA table_info({tabela})")}


def _email_do_acervo() -> str | None:
    """Encontra a conta dona desta instalação sem inventar uma nova."""
    candidatos: set[int] = set()
    if _tabela_tem_coluna("processing_jobs", "dono_id"):
        candidatos = {
            linha[0]
            for linha in c.execute(
                "SELECT DISTINCT dono_id FROM processing_jobs WHERE dono_id IS NOT NULL"
            )
        }
    if not candidatos:
        for tabela in ("notas", "estudos", "canvas_secoes"):
            if _tabela_tem_coluna(tabela, "pessoa_id"):
                candidatos.update(
                    linha[0]
                    for linha in c.execute(
                        f"SELECT DISTINCT pessoa_id FROM {tabela} WHERE pessoa_id IS NOT NULL"
                    )
                )
    if not candidatos:
        pessoas = [linha[0] for linha in c.execute("SELECT id FROM pessoas")]
        if len(pessoas) == 1:
            candidatos.add(pessoas[0])
    if len(candidatos) != 1:
        return None
    linha = c.execute(
        "SELECT email FROM pessoas WHERE id = ?", (next(iter(candidatos)),)
    ).fetchone()
    return linha[0] if linha else None


if EMAIL_PEDIDO == "auto":
    EMAIL = _email_do_acervo()
    if not EMAIL:
        print(
            "não há uma única conta dona do acervo; defina MEKORA_EMAIL",
            file=sys.stderr,
        )
        raise SystemExit(3)
else:
    EMAIL = EMAIL_PEDIDO

if os.environ.get("MEKORA_SOMENTE_EMAIL") == "1":
    print(EMAIL)
    raise SystemExit(0)

# SEM FUSO NA STRING, e isto derrubava a entrada com 500.
#
# A rota grava `2026-09-01 16:34:51.928452`; este script gravava
# `2026-09-01 20:23:30.529482+00:00`, porque `datetime.now(timezone.utc)` traz o
# deslocamento. O SQLite guarda texto, e o leitor de DATETIME do SQLAlchemy não
# analisa o `+00:00` — a coluna voltava como erro e o `/entrar/{token}`
# respondia 500 sem log nenhum.
#
# O modelo usa `agora()` de `app.models.pessoa`, que é ingênuo em UTC. Aqui é o
# mesmo: `utcnow()` sem fuso.
agora = datetime.utcnow()

linha = c.execute("SELECT id FROM pessoas WHERE email = ?", (EMAIL,)).fetchone()
if linha is None:
    # Bancos antigos não têm `uuid` e a coluna `vista_em` nunca fez parte do
    # modelo atual. Descobrimos o esquema para que o link local continue
    # funcionando durante a migração de uma instalação já usada, sem alterar
    # a estrutura do banco às escondidas.
    colunas = {linha[1] for linha in c.execute("PRAGMA table_info(pessoas)")}
    campos = ["email", "criada_em"]
    valores = [EMAIL, agora]
    if "uuid" in colunas:
        campos.append("uuid")
        valores.append(secrets.token_hex(16))
    if "vista_em" in colunas:
        campos.append("vista_em")
        valores.append(agora)
    marcadores = ", ".join("?" for _ in campos)
    c.execute(
        f"INSERT INTO pessoas ({', '.join(campos)}) VALUES ({marcadores})",
        valores,
    )
    pessoa = c.execute("SELECT id FROM pessoas WHERE email = ?", (EMAIL,)).fetchone()[0]
else:
    pessoa = linha[0]

# O TOKEN NÃO É GUARDADO — o banco recebe o resumo, como na rota de verdade. Um
# script de desenvolvimento que guardasse o token em claro ensinaria a fazer
# isso, e um dia alguém copiaria o padrão para o código que vai ao ar.
token = secrets.token_urlsafe(32)
resumo = hashlib.sha256(token.encode("utf-8")).hexdigest()

c.execute(
    "INSERT INTO chaves (pessoa_id, resumo, criada_em, expira_em) VALUES (?, ?, ?, ?)",
    (pessoa, resumo, agora, agora + VALIDADE),
)
c.commit()

print(token)
