"""Handshake SMTP compartilhado pelas superfícies de envio do Mekora."""

from __future__ import annotations

import smtplib


def autenticar_smtp(servidor: smtplib.SMTP, usuario: str, senha: str) -> None:
    """Negocia STARTTLS e usa um único mecanismo de autenticação."""

    servidor.ehlo()
    servidor.starttls()
    servidor.ehlo()
    mecanismos = str(getattr(servidor, "esmtp_features", {}).get("auth", "")).upper().split()
    if "PLAIN" in mecanismos and hasattr(servidor, "auth"):
        servidor.auth(
            "PLAIN",
            lambda _desafio=None: f"\0{usuario}\0{senha}",
            initial_response_ok=False,
        )
        return
    try:
        servidor.login(usuario, senha, initial_response_ok=False)
    except TypeError:
        servidor.login(usuario, senha)
