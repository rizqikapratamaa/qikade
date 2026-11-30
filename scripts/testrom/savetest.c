/* Qikade save-sync test cartridge (original homebrew, public domain).
 * Shows a counter stored in cartridge SRAM: press A to increment it and write it to SRAM.
 * Background colour and the number of white squares change with the counter, so a
 * screenshot tells you which save is loaded. Built by build.sh; no BIOS needed (mGBA HLE). */
typedef unsigned short u16;
typedef unsigned char u8;
#define REG_DISPCNT (*(volatile u16 *)0x04000000)
#define REG_VCOUNT (*(volatile u16 *)0x04000006)
#define REG_KEYINPUT (*(volatile u16 *)0x04000130)
#define VRAM ((volatile u16 *)0x06000000)
#define SRAM ((volatile u8 *)0x0E000000)

__attribute__((noreturn, section(".text.entry"))) void entry(void) {
  REG_DISPCNT = 0x0403; /* mode 3, BG2 */
  u8 c = (SRAM[1] == 0x5A) ? SRAM[0] : 0;
  u16 prev = 0x3FF;
  u8 drawn = 1;
  for (;;) {
    while (REG_VCOUNT >= 160) {}
    while (REG_VCOUNT < 160) {}
    u16 keys = REG_KEYINPUT;
    if ((prev & 1) && !(keys & 1)) {
      c++;
      SRAM[0] = c;
      SRAM[1] = 0x5A;
      drawn = 1;
    }
    prev = keys;
    if (!drawn) continue;
    drawn = 0;
    u16 bg = (u16)(((c * 5u) & 31u) | (((c * 11u + 4u) & 31u) << 5) | (((c * 3u + 10u) & 31u) << 10));
    for (int i = 0; i < 240 * 160; i++) VRAM[i] = bg;
    for (int k = 0; k < c && k < 60; k++) {
      int x0 = 12 + (k % 20) * 11, y0 = 40 + (k / 20) * 20;
      for (int y = 0; y < 8; y++)
        for (int x = 0; x < 8; x++) VRAM[(y0 + y) * 240 + x0 + x] = 0x7FFF;
    }
  }
}
