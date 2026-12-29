#!/usr/bin/env python3
"""Write a simple Daycast launcher PNG without third-party image libraries."""
import struct, zlib, pathlib

def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

def png(path, size=192):
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            # rounded teal tile with a marigold D-like bar
            nx, ny = x / size, y / size
            inside = 0.08 < nx < 0.92 and 0.08 < ny < 0.92
            mark = 0.28 < nx < 0.42 and 0.28 < ny < 0.72
            bowl = (nx - 0.52) ** 2 / 0.05 + (ny - 0.50) ** 2 / 0.045 < 1 and nx > 0.40
            if not inside:
                row += bytes((244, 239, 228, 255))
            elif mark or bowl:
                row += bytes((227, 160, 8, 255))
            else:
                row += bytes((11, 70, 61, 255))
        rows.append(bytes(row))
    raw = b"".join(rows)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    pathlib.Path(path).write_bytes(data)

root = pathlib.Path(__file__).resolve().parents[1]
out = root / "android" / "res" / "drawable"
out.mkdir(parents=True, exist_ok=True)
png(out / "ic_launcher.png")
print(out / "ic_launcher.png")
