"""Menjalankan backend yang tidak bisa menghubungi alamat di luar laptop ini.

Audit hook Python melihat semua koneksi, termasuk yang dibuat oleh library.
Dipakai oleh test Playwright, dari folder backend:  python ../frontend/e2e/offline_backend.py PORT
"""

import os
import sys

LOCAL = {"localhost", "127.0.0.1", "::1", "", None}


def block_internet(event, args):
    if event == "socket.connect":
        address = args[1]
        host = address[0] if isinstance(address, tuple) else None
    elif event == "socket.getaddrinfo":
        host = args[0].decode() if isinstance(args[0], bytes) else args[0]
    else:
        return
    if host not in LOCAL:
        print(f"AKSES INTERNET DIBLOKIR: {host}", file=sys.stderr, flush=True)
        raise OSError(f"Akses internet diblokir: {host}")


if __name__ == "__main__":
    sys.addaudithook(block_internet)
    sys.path.insert(0, os.getcwd())
    import uvicorn

    uvicorn.run("app.main:app", port=int(sys.argv[1]), access_log=False)
