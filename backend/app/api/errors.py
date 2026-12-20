"""Pesan error request dalam Bahasa Indonesia."""

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

_MESSAGES = {
    "greater_than_equal": "nilainya minimal {ge}",
    "less_than_equal": "nilainya maksimal {le}",
    "float_parsing": "harus berupa angka",
    "finite_number": "harus berupa angka",
    "int_parsing": "harus berupa bilangan bulat",
    "int_from_float": "harus berupa bilangan bulat",
    "bool_parsing": "harus true atau false",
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


def _describe(error: dict) -> str:
    template = _MESSAGES.get(error["type"], "nilainya tidak valid")
    message = f"Parameter '{error['loc'][-1]}' {template.format(**error.get('ctx', {}))}"
    if error["type"] in ("missing", "extra_forbidden"):
        return f"{message}."
    return f"{message} (dikirim: {error.get('input')})."
