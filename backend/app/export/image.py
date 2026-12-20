"""Membaca gambar petri net yang dikirim frontend."""

import base64
from io import BytesIO

from PIL import Image

MAX_IMAGE_BYTES = 15 * 1024 * 1024
# PNG kecil bisa mengembang jadi gambar raksasa di memori.
MAX_IMAGE_PIXELS = 50_000_000

INVALID = "Gambar petri net bukan file PNG yang valid."
TOO_LARGE = "Gambar petri net terlalu besar (maksimal 15 MB)."
TOO_MANY_PIXELS = "Gambar petri net terlalu besar (maksimal 50 juta piksel)."


class ImageError(ValueError):
    """Gambar ditolak; pesannya untuk pengguna."""


def decode_png(encoded: str) -> Image.Image:
    """Ubah PNG base64 menjadi gambar RGB berlatar putih."""
    if len(encoded) > (MAX_IMAGE_BYTES + 2) // 3 * 4:
        raise ImageError(TOO_LARGE)
    try:
        content = base64.b64decode(encoded, validate=True)
        image = Image.open(BytesIO(content), formats=["PNG"])
        if image.width * image.height > MAX_IMAGE_PIXELS:
            raise ImageError(TOO_MANY_PIXELS)
        image.load()  # open() hanya membaca header
    except ImageError:
        raise
    except Image.DecompressionBombError as exc:
        raise ImageError(TOO_MANY_PIXELS) from exc
    except (ValueError, OSError, SyntaxError) as exc:
        raise ImageError(INVALID) from exc

    rgba = image.convert("RGBA")
    flat = Image.new("RGB", rgba.size, "white")
    flat.paste(rgba, mask=rgba.getchannel("A"))
    return flat
