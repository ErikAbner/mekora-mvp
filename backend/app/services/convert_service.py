"""
Serviço de conversão para EPUB — Fase 5 / Fase A.

Usa `ebook-convert` do Calibre para converter qualquer formato suportado
para EPUB, injetando metadados (título, autor, idioma) e capa selecionada.

Formatos de entrada suportados pelo Calibre nativamente:
    PDF, DOCX, ODT, RTF, TXT, HTML, EPUB e outros.

Pré-requisito no macOS:
    Calibre instalado em /Applications/calibre.app
    Adicionar ao PATH: /Applications/calibre.app/Contents/MacOS/
    Ou criar symlink: ln -s /Applications/calibre.app/Contents/MacOS/ebook-convert /usr/local/bin/ebook-convert
"""

from __future__ import annotations

import shutil
import subprocess  # noqa: F401  # mantido para compatibilidade com testes que fazem monkeypatch
import sys
from pathlib import Path
from typing import Callable, Optional

from app.core.config import STORAGE_INPUT, STORAGE_OUTPUT, STORAGE_TEMP
from app.core.limits import limits
from app.services.subprocess_runner import ExternalToolCancelled, ExternalToolError, run_external


class ConversionCancelled(Exception):
    """A conversão foi interrompida a pedido da pessoa.

    Separada de `ConversionFailedError` porque cancelar não é falhar: o job
    volta ao estado em que pode ser preparado de novo, sem mensagem de erro.
    """


class ConversionFailedError(Exception):
    """Lançada quando ebook-convert retorna código de saída diferente de 0."""


def encontrar_ebook_convert() -> str:
    no_path = shutil.which("ebook-convert")
    if no_path:
        return no_path
    if sys.platform == "darwin":
        no_app = Path("/Applications/calibre.app/Contents/MacOS/ebook-convert")
        if no_app.is_file():
            return str(no_app)
    return "ebook-convert"


def convert_to_epub(
    input_path: Path,
    output_epub: Path,
    title: str,
    author: str,
    language: str,
    cover: Optional[Path] = None,
    deve_parar: Optional[Callable[[], bool]] = None,
) -> None:
    """
    Converte *input_path* para EPUB via ebook-convert (Calibre).

    Args:
        input_path:   Arquivo de entrada em qualquer formato suportado pelo Calibre
                      (PDF, DOCX, ODT, RTF, TXT, HTML, EPUB, etc.).
        output_epub:  Caminho de destino do EPUB gerado.
        title:        Título a embutir nos metadados do EPUB.
        author:       Autor a embutir nos metadados do EPUB.
        language:     Código de idioma ISO 639-2 (ex: "por", "eng").
        cover:        Imagem PNG/JPEG opcional para usar como capa.
        deve_parar:   Consultada durante a espera; um "sim" encerra o Calibre e
                      levanta `ConversionCancelled`.

    Raises:
        ConversionFailedError: Se ebook-convert retornar código ≠ 0.
        ConversionCancelled:   Se a pessoa pediu para parar.
    """
    output_epub.parent.mkdir(parents=True, exist_ok=True)

    cmd = [
        encontrar_ebook_convert(),
        str(input_path),
        str(output_epub),
        "--title", title,
        "--authors", author,
        "--language", language,
    ]
    if cover and cover.exists():
        cmd += ["--cover", str(cover)]

    try:
        run_external(
            cmd,
            timeout_seconds=limits.calibre_timeout_seconds,
            tool_label="ebook-convert",
            input_path=input_path,
            allowed_roots=(STORAGE_INPUT, STORAGE_OUTPUT, STORAGE_TEMP),
            deve_parar=deve_parar,
        )
    except ExternalToolCancelled:
        # O EPUB parcial não fica para trás: o Calibre escreve o arquivo de
        # destino enquanto trabalha, e um EPUB truncado no disco é pior que
        # nenhum — a próxima conversão o sobrescreveria, mas até lá ele existe
        # com um nome que promete um livro.
        output_epub.unlink(missing_ok=True)
        raise ConversionCancelled()
    except ExternalToolError as exc:
        raise ConversionFailedError(exc.public_message)
