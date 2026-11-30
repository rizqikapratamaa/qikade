"""Build dstouch.nds (DS touch test cartridge) from arm9.c + arm7.c with clang, no linker.
Each CPU's code is position independent and relocation free, copied raw into the ROM."""
import struct, subprocess, sys, pathlib, tempfile

here = pathlib.Path(__file__).resolve().parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else here / "dstouch.nds"


def compile_text(src, cpu):
    with tempfile.TemporaryDirectory() as tmp:
        obj = pathlib.Path(tmp) / "x.o"
        subprocess.run(["clang", "--target=arm-none-eabi", f"-mcpu={cpu}", "-marm", "-Os", "-ffreestanding",
                        "-fno-builtin", "-nostdlib", "-fno-unwind-tables", "-fno-exceptions", "-c", str(here / src), "-o", str(obj)], check=True)
        elf = obj.read_bytes()
    shoff, = struct.unpack_from("<I", elf, 0x20)
    shentsize, shnum, shstrndx = struct.unpack_from("<HHH", elf, 0x2E)
    secs = [struct.unpack_from("<IIIIIIIIII", elf, shoff + i * shentsize) for i in range(shnum)]
    name = lambda s: elf[secs[shstrndx][4] + s[0]:].split(b"\0", 1)[0].decode()
    texts = [s for s in secs if name(s).startswith(".text") and s[5] > 0]
    # .ARM.exidx unwind tables are not copied, so their relocations do not matter.
    relocs = [name(s) for s in secs if name(s).startswith(".rel") and ".ARM.exidx" not in name(s)]
    if relocs or len(texts) != 1:
        sys.exit(f"{src}: expected one relocation-free .text, got {[name(s) for s in texts]} {relocs}")
    code = elf[texts[0][4]:texts[0][4] + texts[0][5]]
    return code + b"\0" * (-len(code) % 0x200)


def crc16(data):
    crc = 0xFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if crc & 1 else crc >> 1
    return crc


arm9 = compile_text("arm9.c", "arm946e-s")
arm7 = compile_text("arm7.c", "arm7tdmi")
h = bytearray(0x200)
h[0x000:0x00C] = b"QIKADETOUCH\0"
h[0x00C:0x010] = b"QTCH"
h[0x010:0x012] = b"00"
arm9_off, arm7_off = 0x200, 0x200 + len(arm9)
struct.pack_into("<IIII", h, 0x020, arm9_off, 0x02000000, 0x02000000, len(arm9))
struct.pack_into("<IIII", h, 0x030, arm7_off, 0x02380000, 0x02380000, len(arm7))
struct.pack_into("<II", h, 0x060, 0x00586000, 0x001808F8)  # ROM control (ndstool defaults)
struct.pack_into("<H", h, 0x06E, 0x051E)
total = arm7_off + len(arm7)
struct.pack_into("<II", h, 0x080, total, 0x4000)
struct.pack_into("<H", h, 0x15E, crc16(h[:0x15E]))
rom = bytes(h) + arm9 + arm7
rom += b"\xff" * (-len(rom) % 0x20000)
out.write_bytes(rom)
print(f"wrote {out} ({len(rom)} bytes; arm9 {len(arm9)}, arm7 {len(arm7)})")
