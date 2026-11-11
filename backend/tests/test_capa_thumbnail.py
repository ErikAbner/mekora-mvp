from pathlib import Path
from types import SimpleNamespace

from PIL import Image

from app.services import capa_service


def test_url_da_capa_usa_miniatura_sem_alterar_original(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(capa_service, "STORAGE_COVERS", tmp_path / "covers")
    job = SimpleNamespace(id=17, token_publico="livro-publico")
    integral = capa_service.arquivo(job.id)
    integral.parent.mkdir(parents=True)
    Image.new("RGB", (1800, 2600), "#d84b8a").save(integral, "PNG")
    tamanho_integral = integral.stat().st_size

    assert capa_service.url(job) == "/storage/covers/livro-publico/capa-estante.webp"
    leve = capa_service.miniatura(job.id)
    assert capa_service._gerar_miniatura(integral, leve) == leve
    assert integral.stat().st_size == tamanho_integral
    with Image.open(leve) as imagem:
        assert imagem.size == (840, 1188)
        assert imagem.format == "WEBP"
