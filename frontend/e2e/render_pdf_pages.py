"""Ubah halaman penting sebuah laporan PDF menjadi PNG untuk diperiksa mata.

    python render_pdf_pages.py laporan.pdf awalan-nama nama=teks [nama=teks ...]

Halaman 1 selalu dirender. Untuk setiap `nama=teks` dirender halaman pertama yang
memuat teks itu. Keluarannya JSON berisi jumlah halaman dan file yang dibuat.
"""

import json
import re
import sys

import pypdfium2


def squash(text: str) -> str:
    return re.sub(r"\s+", "", text)


def main(pdf_path: str, prefix: str, *wanted: str) -> None:
    pdf = pypdfium2.PdfDocument(pdf_path)
    texts = [squash(page.get_textpage().get_text_bounded()) for page in pdf]
    targets = {"judul": 0}
    for item in wanted:
        name, text = item.split("=", 1)
        targets[name] = next(i for i, content in enumerate(texts) if squash(text) in content)

    files = []
    for name, index in targets.items():
        files.append(f"{prefix}-{name}.png")
        pdf[index].render(scale=1.6).to_pil().save(files[-1])
    print(json.dumps({"pages": len(pdf), "files": files}))


main(*sys.argv[1:])
