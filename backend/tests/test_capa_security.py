from __future__ import annotations

import zipfile
from pathlib import Path
from types import SimpleNamespace

from PIL import Image

from app.services import capa_service


def test_capa_embutida_rejeita_entidade_xml(tmp_path: Path, monkeypatch) -> None:
    epub = tmp_path / "hostil.epub"
    container = '''<?xml version="1.0"?>
<!DOCTYPE container [<!ENTITY caminho "OPS/content.opf">]>
<container><rootfiles><rootfile full-path="&caminho;"/></rootfiles></container>'''
    with zipfile.ZipFile(epub, "w") as archive:
        archive.writestr("META-INF/container.xml", container)

    monkeypatch.setattr(capa_service, "STORAGE_COVERS", tmp_path / "covers")
    job = SimpleNamespace(id=991, input_path=str(epub))

    assert capa_service._capa_embutida(job) is None
    assert not capa_service.original(job.id).exists()


def test_url_da_capa_gera_versao_leve_sem_alterar_original(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(capa_service, "STORAGE_COVERS", tmp_path / "covers")
    job = SimpleNamespace(id=17, token_publico="livro-publico")
    integral = capa_service.arquivo(job.id)
    integral.parent.mkdir(parents=True)
    Image.new("RGB", (1800, 2600), "#d84b8a").save(integral, "PNG")
    tamanho_integral = integral.stat().st_size

    endereco = capa_service.url(job)

    leve = capa_service.miniatura(job.id)
    assert endereco == "/storage/covers/livro-publico/capa-estante.webp"
    assert not leve.exists()  # a listagem não decodifica capas fora da tela
    assert capa_service._gerar_miniatura(integral, leve) == leve
    assert leve.exists()
    assert integral.exists()
    assert integral.stat().st_size == tamanho_integral
    with Image.open(leve) as imagem:
        assert imagem.size == (840, 1188)
        assert imagem.format == "WEBP"
