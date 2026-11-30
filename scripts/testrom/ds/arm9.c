/* Qikade DS touch test cartridge, ARM9 side (original homebrew, public domain).
 * Bottom screen: a white dot is drawn wherever the touch screen is pressed; B clears it.
 * Corner markers show the screen edges. Top screen: blue, turns green while A is held,
 * so virtual controls can be checked too. Touch data comes from the ARM7 via main RAM. */
typedef unsigned short u16;
typedef unsigned int u32;
typedef volatile unsigned char vu8;
typedef volatile u16 vu16;
typedef volatile u32 vu32;
#define POWCNT1 (*(vu16 *)0x04000304)
#define DISPCNT_A (*(vu32 *)0x04000000)
#define DISPCNT_B (*(vu32 *)0x04001000)
#define VCOUNT (*(vu16 *)0x04000006)
#define VRAMCNT_A (*(vu8 *)0x04000240)
#define KEYINPUT (*(vu16 *)0x04000130)
#define VRAM_A ((vu16 *)0x06800000)
#define PAL_B ((vu16 *)0x05000400)
#define SHARED ((vu32 *)0x02300000)
#define MAGIC 0x51544348u

static inline __attribute__((always_inline)) void fill(int x0, int y0, int w, int h, u16 c) {
  for (int y = y0; y < y0 + h; y++)
    for (int x = x0; x < x0 + w; x++)
      if (x >= 0 && x < 256 && y >= 0 && y < 192) VRAM_A[y * 256 + x] = c;
}

static inline __attribute__((always_inline)) void clear(void) {
  fill(0, 0, 256, 192, 0x0C63);
  fill(0, 0, 8, 8, 0x001F);     /* top-left red */
  fill(248, 0, 8, 8, 0x03E0);   /* top-right green */
  fill(0, 184, 8, 8, 0x7C00);   /* bottom-left blue */
  fill(248, 184, 8, 8, 0x7FE0); /* bottom-right cyan */
}

__attribute__((noreturn, section(".text.entry"))) void entry(void) {
  u32 cp;
  __asm__ volatile("mrc p15, 0, %0, c1, c0, 0" : "=r"(cp));
  cp &= ~(1u | 4u | 0x1000u); /* MPU, data cache, instruction cache off: plain shared RAM */
  __asm__ volatile("mcr p15, 0, %0, c1, c0, 0" ::"r"(cp));

  POWCNT1 = 0x0203;          /* LCDs + both 2D engines; engine A on the lower (touch) screen */
  VRAMCNT_A = 0x80;          /* VRAM A enabled, LCDC mode */
  DISPCNT_A = 0x00020000;    /* engine A: display VRAM A as a framebuffer */
  DISPCNT_B = 0x00010000;    /* engine B: graphics mode, no layers -> backdrop colour */
  clear();
  for (;;) {
    while (VCOUNT >= 192) {}
    while (VCOUNT < 192) {}
    u16 keys = KEYINPUT;
    PAL_B[0] = (keys & 1) ? 0x5000 : 0x03E0; /* A held -> green top screen */
    if (!(keys & 2)) clear();                 /* B clears the dots */
    if (SHARED[0] == MAGIC && SHARED[3]) fill((int)SHARED[1] - 1, (int)SHARED[2] - 1, 3, 3, 0x7FFF);
  }
}
