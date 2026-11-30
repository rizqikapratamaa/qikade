"""Build savetest.gba from savetest.c with clang (ARM target) and no linker.
The code is position independent (no relocations allowed), so .text can be copied raw to 0xC0."""
import struct, subprocess, sys, pathlib, tempfile

here = pathlib.Path(__file__).resolve().parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else here / "savetest.gba"
with tempfile.TemporaryDirectory() as tmp:
    obj = pathlib.Path(tmp) / "savetest.o"
    subprocess.run(["clang", "--target=arm-none-eabi", "-mcpu=arm7tdmi", "-marm", "-Os", "-ffreestanding",
                    "-fno-builtin", "-nostdlib", "-c", str(here / "savetest.c"), "-o", str(obj)], check=True)
    elf = obj.read_bytes()

shoff, = struct.unpack_from("<I", elf, 0x20)
shentsize, shnum, shstrndx = struct.unpack_from("<HHH", elf, 0x2E)
secs = [struct.unpack_from("<IIIIIIIIII", elf, shoff + i * shentsize) for i in range(shnum)]
strtab = secs[shstrndx]
name = lambda s: elf[strtab[4] + s[0]:].split(b"\0", 1)[0].decode()
texts = [s for s in secs if name(s).startswith(".text") and s[5] > 0]
relocs = [name(s) for s in secs if name(s).startswith(".rel") and name(s)[4:].startswith(".text")]
if relocs or len(texts) != 1:
    sys.exit(f"expected one relocation-free .text section, got {[name(s) for s in texts]} relocs={relocs}")
code = elf[texts[0][4]:texts[0][4] + texts[0][5]]

header = bytearray(0xC0)
struct.pack_into("<I", header, 0, 0xEA000000 | ((0xC0 - 8) >> 2))  # b 0x080000C0
header[0xA0:0xAC] = b"QIKADE SAVE "                                  # title
header[0xAC:0xB0] = b"QSAV"                                          # game code
header[0xB0:0xB2] = b"00"
header[0xB2] = 0x96
header[0xBD] = (-(sum(header[0xA0:0xBD]) + 0x19)) & 0xFF            # complement check
rom = bytes(header) + code + b"\0" * ((4 - len(code) % 4) % 4) + b"SRAM_V113\0\0\0"
rom += b"\xff" * (-len(rom) % 0x1000)
out.write_bytes(rom)
print(f"wrote {out} ({len(rom)} bytes, code {len(code)} bytes)")
