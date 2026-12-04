from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

from app.services.markdown_study_service import StudyNote, build_study_package
from sqlalchemy.orm import sessionmaker


def _epub(path: Path) -> Path:
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("mimetype", "application/epub+zip")
        z.writestr(
            "META-INF/container.xml",
            """<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>""",
        )
        z.writestr(
            "EPUB/package.opf",
            """<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="c1" href="text/c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/c2.xhtml" media-type="application/xhtml+xml"/><item id="img" href="images/mapa.png" media-type="image/png"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>""",
        )
        z.writestr(
            "EPUB/text/c1.xhtml",
            """<html><head><title>Entrada</title></head><body><h1>Primeiro passo</h1><p>Texto com <strong>força</strong> e <em>ênfase</em>.</p><ul><li>um</li><li>dois</li></ul><blockquote>Uma citação.</blockquote><aside epub:type="footnote">Nota explicativa.</aside><img src="../images/mapa.png" alt="Mapa"/></body></html>""",
        )
        z.writestr(
            "EPUB/text/c2.xhtml",
            """<html><body><h2>Segundo passo</h2><p>Veja a <a href="https://example.test/fonte">fonte</a>.</p></body></html>""",
        )
        z.writestr("EPUB/images/mapa.png", b"\x89PNG\r\n\x1a\n")
    return path


def test_package_preserves_structure_assets_notes_and_provenance(tmp_path):
    payload = build_study_package(
        _epub(tmp_path / "book.epub"),
        title="Livro de teste",
        author="Autora",
        notes=[StudyNote(0, 10, 18, "Texto marcado", "Minha leitura")],
    )
    with zipfile.ZipFile(io.BytesIO(payload)) as package:
        names = package.namelist()
        assert "livro-completo.md" in names
        assert "sumario.md" in names
        assert "notas-e-destaques.md" in names
        assert "referencias.md" in names
        assert "como-usar-com-ia.md" in names
        assert "leia-primeiro.md" in names
        assert "mapa-do-conteudo.md" in names
        assert "manifest.json" in names
        assert "indice-de-busca.jsonl" in names
        assert len([name for name in names if name.startswith("capitulos/")]) == 2
        assets = [name for name in names if name.startswith("assets/")]
        assert len(assets) == 1

        complete = package.read("livro-completo.md").decode()
        assert "# Primeiro passo" in complete
        assert "**força**" in complete
        assert "*ênfase*" in complete
        assert "- um" in complete
        assert "> Uma citação." in complete
        assert "> **Nota**" in complete
        assert "](assets/" in complete
        assert "fonte=EPUB/text/c1.xhtml" in complete

        chapter = package.read([name for name in names if name.startswith("capitulos/001-")][0]).decode()
        assert "](../assets/" in chapter

        notes = package.read("notas-e-destaques.md").decode()
        assert "> Texto marcado" in notes
        assert "Minha leitura" in notes
        assert "caracteres=10-18" in notes

        references = package.read("referencias.md").decode()
        assert "[fonte](https://example.test/fonte)" in references

        content_map = package.read("mapa-do-conteudo.md").decode()
        assert "As amostras abaixo são trechos literais" in content_map
        assert "Primeiro passo" in content_map
        assert "Texto com força e ênfase" in content_map

        manifest = json.loads(package.read("manifest.json"))
        assert manifest["schema"] == "mekora.study-package.v1"
        assert manifest["chapters"][0]["file"].startswith("capitulos/001-")
        assert manifest["chapters"][0]["block_count"] > 0

        blocks = [json.loads(line) for line in package.read("indice-de-busca.jsonl").decode().splitlines()]
        assert any(block["id"] == "cap-001-bloco-0001" for block in blocks)
        assert any(block["kind"] == "citacao" and "Uma citação" in block["text"] for block in blocks)
        assert any(block["heading_path"] == ["Primeiro passo"] for block in blocks)


def test_package_does_not_claim_notes_when_there_are_none(tmp_path):
    payload = build_study_package(_epub(tmp_path / "book.epub"), title="Sem notas")
    with zipfile.ZipFile(io.BytesIO(payload)) as package:
        text = package.read("notas-e-destaques.md").decode()
    assert "Nenhuma nota ou destaque" in text


def test_download_route_includes_only_the_owners_notes(client, test_engine, tmp_storage):
    from app.models.nota import Nota
    from app.models.pessoa import Pessoa
    from app.models.processing_job import ProcessingJob

    epub = _epub(tmp_storage / "book.epub")
    Session = sessionmaker(bind=test_engine)
    db = Session()
    try:
        owner = db.query(Pessoa).filter(Pessoa.email == "teste@mekora.local").first()
        job = ProcessingJob(
            original_filename="book.pdf",
            status="converted",
            conversion_status="done",
            epub_path=str(epub),
            final_title="Livro da rota",
            dono_id=owner.id,
        )
        db.add(job)
        db.flush()
        db.add(Nota(
            pessoa_id=owner.id,
            job_id=job.id,
            capitulo=0,
            de=1,
            ate=5,
            trecho="Minha marca",
            comentario="Minha nota",
        ))
        db.add(Nota(
            pessoa_id=owner.id,
            job_id=job.id,
            capitulo=0,
            de=20,
            ate=28,
            trecho="Ainda incompleta",
            comentario="",
            estado="rascunho",
        ))
        db.commit()
        job_id = job.id
    finally:
        db.close()

    response = client.get(f"/jobs/{job_id}/material-de-estudo")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    assert "livro-da-rota-material-de-estudo.zip" in response.headers["content-disposition"]
    with zipfile.ZipFile(io.BytesIO(response.content)) as package:
        notes = package.read("notas-e-destaques.md").decode()
    assert "Minha marca" in notes
    assert "Minha nota" in notes
    assert "Ainda incompleta" not in notes
