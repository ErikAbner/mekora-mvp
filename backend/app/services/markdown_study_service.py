"""Exporta um EPUB pronto como material de estudo em Markdown.

O EPUB continua sendo a fonte canônica do livro. Este módulo só cria uma
derivação portátil, no momento do download, para anotar, pesquisar e levar a
uma ferramenta de IA escolhida pela própria pessoa.
"""

from __future__ import annotations

import hashlib
import html
import io
import json
import posixpath
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit

from bs4 import BeautifulSoup, NavigableString, Tag
from defusedxml import ElementTree as SafeET


@dataclass(frozen=True)
class StudyNote:
    chapter: int
    start: int
    end: int
    excerpt: str
    comment: str
    source: str = "leitura"
    color: str = "amarelo"


@dataclass(frozen=True)
class _Chapter:
    source: str
    title: str
    markdown: str
    file_name: str
    headings: tuple[str, ...]
    preview: str
    characters: int


@dataclass(frozen=True)
class _IndexBlock:
    identifier: str
    chapter: int
    chapter_title: str
    file_name: str
    source: str
    kind: str
    heading_path: tuple[str, ...]
    text: str


_SPACE = re.compile(r"[\t\r\f\v ]+")
_BLANKS = re.compile(r"\n{3,}")
_SLUG = re.compile(r"[^a-z0-9]+")
_BLOCK_TAGS = {
    "address", "article", "aside", "blockquote", "div", "dl", "fieldset",
    "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4",
    "h5", "h6", "header", "hr", "li", "main", "nav", "ol", "p", "pre",
    "section", "table", "ul",
}
_INDEX_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "blockquote", "aside", "figcaption", "pre", "table"}


def _slug(value: str, fallback: str = "livro") -> str:
    import unicodedata

    clean = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    return _SLUG.sub("-", clean).strip("-") or fallback


def study_package_name(title: str) -> str:
    return f"{_slug(title)}-material-de-estudo.zip"


def _text(node: Tag) -> str:
    return _SPACE.sub(" ", node.get_text(" ", strip=True)).strip()


def _inline(node, image_for) -> str:
    if isinstance(node, NavigableString):
        return _SPACE.sub(" ", str(node))
    if not isinstance(node, Tag):
        return ""
    name = node.name.lower()
    content = "".join(_inline(child, image_for) for child in node.children).strip()
    if name in {"strong", "b"} and content:
        return f"**{content}**"
    if name in {"em", "i"} and content:
        return f"*{content}*"
    if name == "code" and content:
        return f"`{content.replace('`', 'ˋ')}`"
    if name == "br":
        return "  \n"
    if name == "a":
        href = node.get("href", "").strip()
        return f"[{content}]({href})" if href and content else content
    if name == "img":
        src = node.get("src", "").strip()
        target = image_for(src) if src else None
        alt = node.get("alt", "").strip() or "Imagem do livro"
        return f"![{alt}]({target})" if target else f"_{alt}_"
    return content


def _block(node: Tag, image_for, depth: int = 0) -> str:
    name = node.name.lower()
    if name in {"h1", "h2", "h3", "h4", "h5", "h6"}:
        level = int(name[1])
        return f"{'#' * level} {_inline(node, image_for).strip()}\n\n"
    if name == "p":
        content = _inline(node, image_for).strip()
        return f"{content}\n\n" if content else ""
    if name == "blockquote":
        content = _blocks(node, image_for, depth + 1).strip()
        return "\n".join(f"> {line}" if line else ">" for line in content.splitlines()) + "\n\n"
    if name in {"ul", "ol"}:
        ordered = name == "ol"
        lines: list[str] = []
        for index, item in enumerate(node.find_all("li", recursive=False), start=1):
            prefix = f"{index}." if ordered else "-"
            content = _inline(item, image_for).strip()
            lines.append(f"{'  ' * depth}{prefix} {content}")
        return "\n".join(lines) + "\n\n" if lines else ""
    if name == "aside":
        content = _blocks(node, image_for, depth + 1).strip() or _inline(node, image_for).strip()
        if not content:
            return ""
        return f"> **Nota**\n>\n" + "\n".join(f"> {line}" for line in content.splitlines()) + "\n\n"
    if name == "figure":
        return _blocks(node, image_for, depth + 1)
    if name == "figcaption":
        content = _inline(node, image_for).strip()
        return f"*{content}*\n\n" if content else ""
    if name == "img":
        return _inline(node, image_for) + "\n\n"
    if name == "pre":
        return f"```\n{node.get_text()}\n```\n\n"
    if name == "hr":
        return "---\n\n"
    if name == "table":
        # Tabelas complexas variam muito entre EPUBs; conservar cada linha é
        # melhor do que achatar tudo num parágrafo sem fronteiras.
        rows = []
        for row in node.find_all("tr"):
            cells = [_text(cell) for cell in row.find_all(["th", "td"], recursive=False)]
            if cells:
                rows.append(" | ".join(cells))
        return "\n".join(rows) + "\n\n" if rows else ""
    if name == "dl":
        lines = []
        for child in node.find_all(["dt", "dd"], recursive=False):
            content = _inline(child, image_for).strip()
            if content:
                lines.append(f"**{content}**" if child.name.lower() == "dt" else f": {content}")
        return "\n".join(lines) + "\n\n" if lines else ""
    if any(isinstance(child, Tag) and child.name.lower() in _BLOCK_TAGS for child in node.children):
        return _blocks(node, image_for, depth)
    content = _inline(node, image_for).strip()
    return f"{content}\n\n" if content else ""


def _blocks(parent: Tag, image_for, depth: int = 0) -> str:
    parts: list[str] = []
    for child in parent.children:
        if isinstance(child, NavigableString):
            value = _SPACE.sub(" ", str(child)).strip()
            if value:
                parts.append(value + "\n\n")
        elif isinstance(child, Tag):
            parts.append(_block(child, image_for, depth))
    return _BLANKS.sub("\n\n", "".join(parts)).strip() + "\n"


def _opf_path(book: zipfile.ZipFile) -> str:
    root = SafeET.fromstring(book.read("META-INF/container.xml"))
    for element in root.iter():
        if element.tag.rsplit("}", 1)[-1] == "rootfile" and element.get("full-path"):
            return element.get("full-path")
    raise ValueError("EPUB sem pacote OPF declarado.")


def _package(book: zipfile.ZipFile):
    opf = _opf_path(book)
    root = SafeET.fromstring(book.read(opf))
    base = posixpath.dirname(opf)
    manifest: dict[str, tuple[str, str]] = {}
    spine: list[str] = []
    for element in root.iter():
        local = element.tag.rsplit("}", 1)[-1]
        if local == "item" and element.get("id") and element.get("href"):
            path = posixpath.normpath(posixpath.join(base, unquote(element.get("href"))))
            manifest[element.get("id")] = (path, element.get("media-type", ""))
        elif local == "itemref" and element.get("idref"):
            spine.append(element.get("idref"))
    return opf, manifest, spine


def _asset_name(source: str) -> str:
    suffix = PurePosixPath(source).suffix.lower() or ".bin"
    stem = _slug(PurePosixPath(source).stem, "imagem")[:48]
    digest = hashlib.sha1(source.encode()).hexdigest()[:8]
    return f"{stem}-{digest}{suffix}"


def _chapter_title(soup: BeautifulSoup, fallback: str) -> str:
    heading = soup.find(["h1", "h2", "h3"])
    if heading and _text(heading):
        return _text(heading)
    title = soup.find("title")
    return _text(title) if title and _text(title) else fallback


def _index_blocks(
    body: Tag,
    *,
    chapter: int,
    chapter_title: str,
    file_name: str,
    source: str,
) -> list[_IndexBlock]:
    """Cria unidades recuperáveis sem resumir nem reinterpretar o conteúdo."""
    result: list[_IndexBlock] = []
    heading_by_level: dict[int, str] = {}
    for node in body.find_all(list(_INDEX_TAGS)):
        if any(
            isinstance(parent, Tag) and parent is not body and parent.name.lower() in _INDEX_TAGS
            for parent in node.parents
        ):
            continue
        text = _text(node)
        if not text:
            continue
        name = node.name.lower()
        if name.startswith("h") and len(name) == 2 and name[1].isdigit():
            level = int(name[1])
            heading_by_level[level] = text
            for deeper in [key for key in heading_by_level if key > level]:
                del heading_by_level[deeper]
            kind = "titulo"
        elif name == "li":
            kind = "item-de-lista"
        elif name == "blockquote":
            kind = "citacao"
        elif name == "aside":
            kind = "nota"
        elif name == "figcaption":
            kind = "legenda"
        elif name == "table":
            kind = "tabela"
        else:
            kind = "paragrafo"
        identifier = f"cap-{chapter:03d}-bloco-{len(result) + 1:04d}"
        result.append(_IndexBlock(
            identifier=identifier,
            chapter=chapter,
            chapter_title=chapter_title,
            file_name=file_name,
            source=source,
            kind=kind,
            heading_path=tuple(heading_by_level[key] for key in sorted(heading_by_level)),
            text=text,
        ))
    return result


def build_study_package(
    epub_path: Path,
    *,
    title: str = "",
    author: str = "",
    notes: list[StudyNote] | None = None,
) -> bytes:
    """Devolve um ZIP autocontido de Markdown, capítulos, notas e imagens."""
    if not epub_path.is_file():
        raise FileNotFoundError(epub_path)
    notes = notes or []
    output = io.BytesIO()
    with zipfile.ZipFile(epub_path) as book, zipfile.ZipFile(
        output, "w", compression=zipfile.ZIP_DEFLATED
    ) as package:
        _, manifest, spine = _package(book)
        chapters: list[_Chapter] = []
        index_blocks: list[_IndexBlock] = []
        copied_assets: dict[str, str] = {}
        references: list[tuple[str, str, str]] = []

        for item_id in spine:
            item = manifest.get(item_id)
            if not item or item[1] not in {"application/xhtml+xml", "text/html"}:
                continue
            source = item[0]
            try:
                soup = BeautifulSoup(book.read(source), "html.parser")
            except KeyError:
                continue
            body = soup.body or soup
            number = len(chapters) + 1

            def image_for(raw_src: str) -> str | None:
                parsed = urlsplit(raw_src)
                if parsed.scheme or raw_src.startswith("data:"):
                    return None
                resolved = posixpath.normpath(posixpath.join(posixpath.dirname(source), unquote(parsed.path)))
                if resolved not in book.namelist():
                    return None
                if resolved not in copied_assets:
                    copied_assets[resolved] = f"assets/{_asset_name(resolved)}"
                    package.writestr(copied_assets[resolved], book.read(resolved))
                return f"../{copied_assets[resolved]}"

            for link in body.find_all("a", href=True):
                label = _text(link)
                href = link.get("href", "").strip()
                if label and href:
                    references.append((str(number), label, href))
            chapter_title = _chapter_title(soup, f"Capítulo {number}")
            markdown = _blocks(body, image_for).strip()
            provenance = f"<!-- mekora: capitulo={number}; fonte={html.escape(source)} -->"
            file_name = f"capitulos/{number:03d}-{_slug(chapter_title, f'capitulo-{number}')}.md"
            plain = _SPACE.sub(" ", body.get_text(" ", strip=True)).strip()
            headings = tuple(_text(node) for node in body.find_all(["h1", "h2", "h3", "h4", "h5", "h6"]) if _text(node))
            chapters.append(_Chapter(
                source,
                chapter_title,
                f"{provenance}\n\n{markdown}\n",
                file_name,
                headings,
                plain[:360],
                len(plain),
            ))
            index_blocks.extend(_index_blocks(
                body,
                chapter=number,
                chapter_title=chapter_title,
                file_name=file_name,
                source=source,
            ))

        actual_title = title.strip() or epub_path.stem
        front = f"# {actual_title}\n\n" + (f"**Autor:** {author.strip()}\n\n" if author.strip() else "")
        front += "_Exportado pelo Mekora a partir do EPUB preparado para leitura._\n"
        complete_chapters = [ch.markdown.replace("](../assets/", "](assets/") for ch in chapters]
        complete = front + "\n\n---\n\n" + "\n\n---\n\n".join(complete_chapters)
        package.writestr("livro-completo.md", complete)
        for chapter in chapters:
            # Dentro de capítulos, imagens apontam um nível acima. No arquivo
            # completo a mesma referência precisa perder esse `../`.
            package.writestr(chapter.file_name, chapter.markdown)

        summary = [f"# Sumário — {actual_title}", ""]
        for chapter in chapters:
            summary.append(f"- [{chapter.title}]({chapter.file_name})")
        package.writestr("sumario.md", "\n".join(summary) + "\n")

        content_map = [
            f"# Mapa do conteúdo — {actual_title}",
            "",
            "Este arquivo serve para localizar onde uma resposta provavelmente está antes de abrir o livro inteiro. As amostras abaixo são trechos literais, não resumos gerados.",
            "",
        ]
        for number, chapter in enumerate(chapters, start=1):
            content_map.extend([
                f"## {number}. [{chapter.title}]({chapter.file_name})",
                "",
                f"**Tamanho:** {chapter.characters} caracteres · **blocos pesquisáveis:** {sum(1 for block in index_blocks if block.chapter == number)}",
                "",
            ])
            if chapter.headings:
                content_map.extend(["**Títulos encontrados:**", ""])
                content_map.extend(f"- {heading}" for heading in chapter.headings)
                content_map.append("")
            if chapter.preview:
                content_map.extend(["**Amostra literal do início:**", "", f"> {chapter.preview}", ""])
        package.writestr("mapa-do-conteudo.md", "\n".join(content_map).rstrip() + "\n")

        manifest = {
            "schema": "mekora.study-package.v1",
            "title": actual_title,
            "author": author.strip() or None,
            "canonical_format": "EPUB",
            "files": {
                "start_here": "leia-primeiro.md",
                "content_map": "mapa-do-conteudo.md",
                "search_index": "indice-de-busca.jsonl",
                "full_book": "livro-completo.md",
                "notes": "notas-e-destaques.md",
                "references": "referencias.md",
            },
            "chapters": [
                {
                    "id": f"cap-{number:03d}",
                    "order": number,
                    "title": chapter.title,
                    "file": chapter.file_name,
                    "source": chapter.source,
                    "characters": chapter.characters,
                    "block_count": sum(1 for block in index_blocks if block.chapter == number),
                }
                for number, chapter in enumerate(chapters, start=1)
            ],
        }
        package.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
        package.writestr(
            "indice-de-busca.jsonl",
            "".join(
                json.dumps({
                    "id": block.identifier,
                    "chapter": block.chapter,
                    "chapter_title": block.chapter_title,
                    "file": block.file_name,
                    "source": block.source,
                    "kind": block.kind,
                    "heading_path": list(block.heading_path),
                    "text": block.text,
                }, ensure_ascii=False) + "\n"
                for block in index_blocks
            ),
        )

        package.writestr(
            "leia-primeiro.md",
            f"""# Encontre antes de ler tudo\n\nEste pacote pertence ao livro **{actual_title}**. Para responder uma dúvida, não comece por `livro-completo.md`.\n\n## Rota curta\n\n1. Leia `mapa-do-conteudo.md`.\n2. Aponte os capítulos e títulos provavelmente relacionados à pergunta.\n3. Consulte `indice-de-busca.jsonl` para localizar blocos exatos, se a ferramenta aceitar JSONL.\n4. Abra somente os arquivos indicados em `capitulos/`.\n5. Use `notas-e-destaques.md` quando a pergunta envolver a leitura da pessoa.\n6. Cite o capítulo e o identificador do bloco; se o material selecionado não responder, diga isso antes de pedir mais capítulos.\n\n## Pedido sugerido\n\n> Leia primeiro apenas `mapa-do-conteudo.md` e `manifest.json`. Diga quais capítulos provavelmente contêm a resposta para minha pergunta e por quê. Depois consulte somente esses capítulos. Diferencie o que o autor afirma da sua interpretação e cite capítulo e bloco de origem.\n\nO Mekora não enviou este conteúdo a nenhuma IA. Você decide quais arquivos compartilhar.\n""",
        )

        notes_lines = [f"# Notas e destaques — {actual_title}", ""]
        if not notes:
            notes_lines.append("Nenhuma nota ou destaque foi registrado neste livro.")
        for index, note in enumerate(notes, start=1):
            notes_lines.extend([
                f"## {index}. Capítulo {note.chapter + 1}",
                "",
                f"> {note.excerpt.strip()}" if note.excerpt.strip() else "_Nota sobre o livro inteiro._",
                "",
            ])
            if note.comment.strip():
                notes_lines.extend([note.comment.strip(), ""])
            notes_lines.append(
                f"<!-- mekora: capitulo={note.chapter + 1}; caracteres={note.start}-{note.end}; fonte={note.source}; cor={note.color} -->"
            )
            notes_lines.append("")
        package.writestr("notas-e-destaques.md", "\n".join(notes_lines))

        ref_lines = [f"# Referências encontradas — {actual_title}", ""]
        if references:
            for chapter, label, href in references:
                ref_lines.append(f"- Capítulo {chapter}: [{label}]({href})")
        else:
            ref_lines.append("Nenhuma referência em link foi identificada no EPUB.")
        package.writestr("referencias.md", "\n".join(ref_lines) + "\n")

        package.writestr(
            "como-usar-com-ia.md",
            f"""# Como usar este material com uma IA\n\nEste pacote pertence ao livro **{actual_title}**. O Mekora não enviou seu conteúdo a nenhuma IA. Você decide onde abrir ou anexar os arquivos.\n\n## Sugestão de uso\n\n1. Comece por `leia-primeiro.md` e `mapa-do-conteudo.md`.\n2. Anexe apenas os capítulos indicados e, se quiser, `notas-e-destaques.md`.\n3. Use `indice-de-busca.jsonl` quando a ferramenta souber pesquisar arquivos estruturados.\n4. Diga à ferramenta para citar capítulo e bloco, sem inventar informações ausentes.\n5. Confira respostas importantes no texto original.\n\n## Privacidade\n\nFerramentas externas têm regras próprias. Não envie livros, notas pessoais ou documentos sigilosos a um serviço em que você não confia.\n""",
        )

    return output.getvalue()
