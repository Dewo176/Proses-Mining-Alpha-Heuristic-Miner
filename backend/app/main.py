"""Titik masuk aplikasi FastAPI."""

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from app.api.errors import catch_unexpected_errors, handle_request_error
from app.api.routes import router

app = FastAPI(title="Process Mining App")

# Didaftarkan sebelum CORS, supaya CORS membungkusnya dari luar.
app.middleware("http")(catch_unexpected_errors)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
    # Supaya frontend bisa membaca nama file PDF.
    expose_headers=["Content-Disposition"],
)

app.add_exception_handler(RequestValidationError, handle_request_error)
app.include_router(router)
