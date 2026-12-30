#!/usr/bin/env python3
"""Mostra no terminal um QR Code para abrir o Web Control no celular.

Uso:
    python show_access_qr.py http://192.168.0.10:5173 [--pin 3312]

O QR Code usa módulos escuros sobre fundo claro (padrão) com cores ANSI
explícitas, então funciona em terminais com tema claro ou escuro. Quando a
saída não é um terminal interativo, imprime uma versão em blocos simples.
"""

from __future__ import annotations

import sys
from urllib.parse import quote

try:
    import qrcode
    from qrcode.constants import ERROR_CORRECT_M
except ModuleNotFoundError:  # pragma: no cover - depende do ambiente
    qrcode = None
    ERROR_CORRECT_M = None

DARK_FG = "30"
DARK_BG = "40"
LIGHT_FG = "37"
LIGHT_BG = "47"
UPPER_HALF_BLOCK = "▀"


def build_url(base_url: str, pin: str | None) -> str:
    base_url = base_url.rstrip("/")
    if pin:
        separator = "&" if "?" in base_url else "?"
        return f"{base_url}{separator}pin={quote(pin, safe='')}"
    return base_url


def render_ansi(matrix: list[list[bool]]) -> str:
    """Renderiza o QR com blocos de meio caractere e cores ANSI explícitas."""
    lines: list[str] = []
    for row_index in range(0, len(matrix), 2):
        top_row = matrix[row_index]
        bottom_row = matrix[row_index + 1] if row_index + 1 < len(matrix) else [False] * len(top_row)
        cells: list[str] = []
        for top, bottom in zip(top_row, bottom_row):
            top_color = DARK_FG if top else LIGHT_FG
            bottom_color = DARK_BG if bottom else LIGHT_BG
            cells.append(f"\x1b[{top_color};{bottom_color}m{UPPER_HALF_BLOCK}")
        lines.append("  " + "".join(cells) + "\x1b[0m")
    return "\n".join(lines)


def render_plain(matrix: list[list[bool]]) -> str:
    """Fallback legível em logs (não depende de cores ANSI)."""
    return "\n".join("  " + "".join("██" if cell else "  " for cell in row) for row in matrix)


def main(argv: list[str]) -> int:
    if len(argv) < 2 or argv[1] in {"-h", "--help"}:
        print(__doc__.strip())
        return 0 if len(argv) >= 2 else 2

    base_url = argv[1]
    pin: str | None = None
    args = argv[2:]
    while args:
        argument = args.pop(0)
        if argument == "--pin":
            if not args:
                print("Erro: --pin exige um valor.", file=sys.stderr)
                return 2
            pin = args.pop(0)
        else:
            print(f"Erro: argumento desconhecido: {argument}", file=sys.stderr)
            return 2

    url = build_url(base_url, pin)

    if qrcode is None:
        print("  QR Code indisponível: instale a dependência com 'pip install -r requirements.txt'.")
        print(f"  Acesse manualmente: {url}")
        return 0

    qr = qrcode.QRCode(error_correction=ERROR_CORRECT_M, border=4)
    qr.add_data(url)
    qr.make(fit=True)
    matrix = [[bool(module) for module in row] for row in qr.get_matrix()]

    print("  Escaneie o QR Code com a câmera do celular (mesma rede Wi-Fi):")
    print()
    if sys.stdout.isatty():
        print(render_ansi(matrix))
    else:
        print(render_plain(matrix))
    print()
    print(f"  Link: {url}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
