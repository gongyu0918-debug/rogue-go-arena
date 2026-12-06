from __future__ import annotations

import ipaddress
import socket


def _candidate_lan_ips() -> list[str]:
    ips: list[str] = []
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.connect(("8.8.8.8", 80))
            ip = sock.getsockname()[0]
            if ip:
                ips.append(ip)
        finally:
            sock.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, family=socket.AF_INET):
            ip = info[4][0]
            if ip and ip not in ips:
                ips.append(ip)
    except OSError:
        pass

    result: list[str] = []
    for ip in ips:
        try:
            addr = ipaddress.ip_address(ip)
        except ValueError:
            continue
        if addr.is_loopback or addr.is_link_local or addr.is_unspecified:
            continue
        if ip not in result:
            result.append(ip)
    return result


def get_access_urls(host: str, port: int) -> dict[str, list[str]]:
    local_urls = [f"http://127.0.0.1:{port}"]
    lan_urls: list[str] = []
    if host in {"0.0.0.0", "::", ""}:
        lan_urls = [f"http://{ip}:{port}" for ip in _candidate_lan_ips()]
    elif host not in {"127.0.0.1", "localhost", "::1"}:
        lan_urls = [f"http://{host}:{port}"]
    return {"local": local_urls, "lan": lan_urls}
