#!/usr/bin/env python3
"""Generate crisp pixel-art Dungeon Bonk launcher icons (PNG) using stdlib only."""
import os
import struct
import zlib

# 16x16 pixel-art icon palette
PALETTE = {
    '.': (10, 7, 15, 255),       # void bg
    's': (24, 17, 36, 255),      # dark stone
    'm': (42, 31, 56, 255),      # mid stone
    'd': (122, 76, 20, 255),     # dark gold border
    'g': (198, 141, 46, 255),    # mid gold border
    'G': (244, 201, 96, 255),    # bright gold
    'y': (255, 240, 184, 255),   # pale gold highlight
    'w': (196, 128, 66, 255),    # bat wood
    'W': (232, 168, 96, 255),    # bat highlight
    'b': (112, 62, 26, 255),     # bat dark wood
    'r': (217, 56, 72, 255),     # crimson ribbon / grip
    'R': (255, 98, 108, 255),    # crimson highlight
    'c': (255, 174, 66, 255),    # ember spark
    'f': (255, 242, 166, 255),   # bright spark core
    'k': (16, 11, 22, 255),      # outline black-purple
}

ICON_GRID = [
    ".dGGGGGGGGGGGGd.",
    "dGyyyyyyyyyyyyGd",
    "GyssssssssssssyG",
    "GysmsmsmsmsmsmsG",
    "GysmsmsmskkkmcfG",
    "GysmssmskwWWkcsG",
    "GysmsmskwWWWksmG",
    "GysmsmkwWWwbksms",
    "GysmsskwWWbksmsG",
    "GysmsmkwWbksfcsG",
    "GysmskkwbksmsssG",
    "GysmkrrbkmsmsmsG",
    "GyskRRrkmsmsmsmG",
    "GysskkssssssssyG",
    "dGyyyyyyyyyyyyGd",
    ".dGGGGGGGGGGGGd.",
]

# Fix row length check (row 7 had trailing 's' instead of 'G')
ICON_GRID[7] = "GysmsmkwWWwbksmG"

def write_png(path, width, height, rgba_bytes):
    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)  # filter type 0 (None)
        raw_rows.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=9)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)

def render_icon(size, round_mask=False):
    grid_h = len(ICON_GRID)
    grid_w = len(ICON_GRID[0])
    out = bytearray(size * size * 4)
    center = (size - 1) * 0.5
    radius = size * 0.48
    corner_r = size * 0.18

    for y in range(size):
        gy = min(grid_h - 1, (y * grid_h) // size)
        row = ICON_GRID[gy]
        for x in range(size):
            gx = min(grid_w - 1, (x * grid_w) // size)
            r, g, b, a = PALETTE[row[gx]]

            if round_mask:
                dist = ((x - center) ** 2 + (y - center) ** 2) ** 0.5
                if dist > radius:
                    a = 0
                elif dist > radius - 1.2:
                    a = int(a * max(0.0, radius - dist) / 1.2)
            else:
                # Subtle rounded square corners
                cx = max(0.0, abs(x - center) - (center - corner_r))
                cy = max(0.0, abs(y - center) - (center - corner_r))
                cd = (cx * cx + cy * cy) ** 0.5
                if cd > corner_r:
                    a = 0
                elif cd > corner_r - 1.0:
                    a = int(a * max(0.0, corner_r - cd))

            idx = (y * size + x) * 4
            out[idx : idx + 4] = bytes((r, g, b, a))
    return out

def main():
    base = os.path.join(os.path.dirname(os.path.abspath(__file__)), "res")
    densities = [
        ("mipmap-mdpi", 48),
        ("mipmap-hdpi", 72),
        ("mipmap-xhdpi", 96),
        ("mipmap-xxhdpi", 144),
        ("mipmap-xxxhdpi", 192),
    ]
    for folder, size in densities:
        write_png(os.path.join(base, folder, "ic_launcher.png"), size, size, render_icon(size, False))
        write_png(os.path.join(base, folder, "ic_launcher_round.png"), size, size, render_icon(size, True))
    print(f"Generated {len(densities) * 2} Dungeon Bonk icon PNGs in {base}")

if __name__ == "__main__":
    main()
