"""The connection that holds the build lock says nothing while a batch runs, for minutes or
for an hour. Cloud networks drop a connection that is silent for a few minutes."""

import socket
import threading

import pytest

from common.db import connect


@pytest.fixture
def postgres_url():
    """A stand-in that logs one client in the way Postgres does, and then only listens."""
    server = socket.create_server(("127.0.0.1", 0))

    def serve():
        client, _ = server.accept()
        with client:
            client.recv(4096)  # the client's hello
            logged_in = b"R" + (8).to_bytes(4) + (0).to_bytes(4)
            ready = b"Z" + (5).to_bytes(4) + b"I"
            client.sendall(logged_in + ready)
            while client.recv(4096):
                pass

    threading.Thread(target=serve, daemon=True).start()
    port = server.getsockname()[1]
    yield f"postgresql://worker@127.0.0.1:{port}/postgres?sslmode=disable&gssencmode=disable"
    server.close()


def test_a_silent_connection_is_kept_alive(postgres_url):
    with connect(postgres_url) as conn:
        sock = socket.fromfd(conn.fileno(), socket.AF_INET, socket.SOCK_STREAM)
        with sock:
            assert sock.getsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE)
            silent_for = sock.getsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPIDLE)
    assert 0 < silent_for <= 120  # seconds; Azure, for one, drops it after 4 minutes
