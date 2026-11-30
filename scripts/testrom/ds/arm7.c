/* Qikade DS touch test cartridge, ARM7 side: poll the touch-screen controller over SPI
 * and publish {magic, x, y, down} in main RAM for the ARM9. */
typedef unsigned short u16;
typedef unsigned int u32;
typedef volatile u16 vu16;
typedef volatile u32 vu32;
#define SPICNT (*(vu16 *)0x040001C0)
#define SPIDATA (*(vu16 *)0x040001C2)
#define KEYXY (*(vu16 *)0x04000136)
#define SHARED ((vu32 *)0x02300000)
#define MAGIC 0x51544348u

static inline void spi_wait(void) { while (SPICNT & 0x80) {} }

static inline __attribute__((always_inline)) u32 tsc(u32 cmd) {
  spi_wait();
  SPICNT = 0x8A01; /* enable, 2 MHz, device = touch screen, hold chip select */
  SPIDATA = cmd;
  spi_wait();
  SPIDATA = 0;
  spi_wait();
  u32 hi = SPIDATA & 0xFF;
  SPICNT = 0x8201; /* last byte: release chip select */
  SPIDATA = 0;
  spi_wait();
  u32 lo = SPIDATA & 0xFF;
  return ((hi << 8) | lo) >> 3; /* 12-bit conversion result */
}

__attribute__((noreturn, section(".text.entry"))) void entry(void) {
  for (;;) {
    u32 down = !(KEYXY & 0x40);
    u32 x = 0, y = 0;
    if (down) {
      x = tsc(0xD1) >> 4; /* raw ADC -> pixel (uncalibrated: raw = pixel << 4) */
      y = tsc(0x91) >> 4;
    }
    SHARED[1] = x;
    SHARED[2] = y;
    SHARED[3] = down;
    SHARED[0] = MAGIC;
  }
}
