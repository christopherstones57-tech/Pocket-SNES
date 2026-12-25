// A tiny, hand-assembled SNES demo cartridge so the emulator can be tried
// without importing anything. It is a 256 KiB LoROM image whose 65816 program
// sets up the screen and then cycles the backdrop colour through CGRAM while a
// delay loop runs — enough to prove the CPU, the PPU and the frame loop work.

export function buildDemoRom() {
  const size = 256 * 1024;
  const rom = new Uint8Array(size);

  // Native mode, 16-bit registers, stack at $1FFF, screen on at full
  // brightness with no layers, then loop: colour 0 = (blue, red) from Y.
  const code = [
    0x78,             // sei
    0x18,             // clc
    0xfb,             // xce           -> native mode
    0xc2, 0x30,       // rep #$30      -> 16-bit A/X/Y
    0xa2, 0xff, 0x1f, // ldx #$1fff
    0x9a,             // txs
    0xe2, 0x20,       // sep #$20      -> 8-bit A
    0xe2, 0x10,       // sep #$10      -> 8-bit X/Y
    0xa9, 0x00,       // lda #$00
    0x8d, 0x21, 0x21, // sta $2121     -> CGRAM address 0
    0x8d, 0x2c, 0x21, // sta $212c     -> show no layers
    0xa9, 0x0f,       // lda #$0f
    0x8d, 0x00, 0x21, // sta $2100     -> full brightness
    0xa0, 0x00,       // ldy #$00
    // loop ($801c):
    0xc8,             // iny
    0x98,             // tya
    0x29, 0x1f,       // and #$1f
    0x8d, 0x22, 0x21, // sta $2122     -> colour 0 low byte (blue)
    0x98,             // tya
    0x29, 0x1f,       // and #$1f
    0x8d, 0x22, 0x21, // sta $2122     -> colour 0 high byte (red)
    0xa2, 0x10,       // ldx #$10
    // delay ($802b):
    0xca,             // dex
    0xd0, 0xfd,       // bne $802b
    0x80, 0xec        // bra $801c
  ];
  rom.set(code, 0);

  // Cartridge header at $7FC0 (file offset 0x7FC0 in a LoROM image).
  writeAscii(rom, 0x7fc0, "POCKET SNES DEMO", 21);
  rom[0x7fd5] = 0x20; // map mode: LoROM
  rom[0x7fd6] = 0x00; // no extra hardware
  rom[0x7fd7] = 0x08; // 256 KiB
  rom[0x7fd8] = 0x00; // no save RAM
  rom[0x7fd9] = 0x01; // North America
  rom[0x7fda] = 0x00; // manufacturer
  rom[0x7fdb] = 0x00; // version

  // Vectors all point at $8000.
  const vectors = [0x7fe4, 0x7fe6, 0x7fe8, 0x7fea, 0x7fee, 0x7ffa, 0x7ffc, 0x7ffe];
  for (const at of vectors) {
    rom[at] = 0x00;
    rom[at + 1] = 0x80;
  }

  let sum = 0;
  for (let i = 0; i < size; i++) sum = (sum + rom[i]) & 0xffff;
  const checksum = sum & 0xffff;
  const complement = checksum ^ 0xffff;
  rom[0x7fdc] = complement & 0xff;
  rom[0x7fdd] = complement >> 8;
  rom[0x7fde] = checksum & 0xff;
  rom[0x7fdf] = checksum >> 8;

  return rom;
}

function writeAscii(bytes, at, text, length) {
  for (let i = 0; i < length; i++) bytes[at + i] = i < text.length ? text.charCodeAt(i) : 0x20;
}
