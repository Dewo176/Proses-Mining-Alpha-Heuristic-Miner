import socket

import pytest
from fastapi.testclient import TestClient

from app.core.store import store
from app.main import app


@pytest.fixture(autouse=True)
def no_internet(monkeypatch):
    """Aplikasi harus jalan tanpa internet, jadi semua test juga begitu."""
    connect = socket.socket.connect

    def guarded(self, address):
        if isinstance(address, tuple) and address[0] not in ("127.0.0.1", "::1"):
            raise AssertionError(f"Mencoba terhubung ke internet: {address}")
        return connect(self, address)

    monkeypatch.setattr(socket.socket, "connect", guarded)


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def upload(client):
    """Upload teks/bytes sebagai file; keyword lain dikirim sebagai mapping."""

    def _upload(content, filename="log.csv", **mapping):
        if isinstance(content, str):
            content = content.encode("utf-8")
        return client.post(
            "/api/datasets/upload", files={"file": (filename, content)}, data=mapping
        )

    return _upload


@pytest.fixture
def assert_rejected(upload):
    """Pastikan upload ditolak dengan 422 dan tidak ada yang tersimpan."""

    def _assert_rejected(*args, **kwargs):
        count_before = len(store)
        response = upload(*args, **kwargs)
        assert response.status_code == 422, response.text
        assert len(store) == count_before
        body = response.json()
        assert body["errors"]
        return body

    return _assert_rejected
