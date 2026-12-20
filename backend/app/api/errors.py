"""Pesan error request dalam Bahasa Indonesia."""

import logging

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

logger = logging.getLogger("uvicorn.error")

_MESSAGES = {
    "greater_than_equal": "nilainya minimal {ge}",
    "less_than_equal": "nilainya maksimal {le}",
    "float_parsing": "harus berupa angka",
    "finite_number": "harus berupa angka",
    "int_parsing": "harus berupa bilangan bulat",
    "int_from_float": "harus berupa bilangan bulat",
    "bool_parsing": "harus true atau false",
    "float_type": "harus berupa angka",
    "int_type": "harus berupa bilangan bulat",
    "bool_type": "harus true atau false",
    "string_type": "harus berupa teks",
    "date_from_datetime_parsing": "harus berupa tanggal, misalnya 2021-12-31",
    "date_parsing": "harus berupa tanggal, misalnya 2021-12-31",
    "list_type": "harus berupa daftar",
    "dict_type": "harus berupa objek JSON",
    "literal_error": "tidak dikenal, pilihannya {expected}",
    "missing": "wajib diisi",
    "extra_forbidden": "tidak dikenal",
}


async def handle_request_error(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    """Samakan bentuknya dengan error upload: HTTP 422 berisi daftar `errors`."""
    return JSONResponse(
        status_code=422, content={"errors": [_describe(e) for e in exc.errors()]}
    )


async def catch_unexpected_errors(request: Request, call_next):
    """Bug di server tetap dijawab dengan JSON.

    Tanpa ini jawaban 500 tidak melewati CORS, lalu browser melaporkannya
    seolah-olah server mati.
    """
    try:
        return await call_next(request)
    except Exception:
        logger.exception("Error tak terduga di %s", request.url.path)
        message = (
            "Terjadi kesalahan di server. Coba ulangi; bila tetap gagal, lihat "
            "pesan di jendela Backend."
        )
        return JSONResponse(status_code=500, content={"errors": [message]})


def _describe(error: dict) -> str:
    if error["type"] == "json_invalid":
        return "Isi request bukan JSON yang valid."
    template = _MESSAGES.get(error["type"], "nilainya tidak valid")
    detail = template.format(**error.get("ctx", {})).replace("' or '", "' atau '")
    message = f"Parameter '{error['loc'][-1]}' {detail}"
    if error["type"] in ("missing", "extra_forbidden"):
        return f"{message}."
    return f"{message} (dikirim: {str(error.get('input'))[:100]})."
