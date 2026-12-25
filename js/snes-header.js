// Reads the SNES internal cartridge header: the game title and the mapping mode.
// The header sits at 0x7FC0 (LoROM) or 0xFFC0 (HiROM), shifted by 0x200 when the
// file carries a copier header. A checksum that complements itself identifies it.

export function parseRomHeader(buffer) {
  const bytes = new Uint8Array(buffer);
  const bases = bytes.length % 1024 === 512 ? [512, 0] : [0];
  let best = null;

  for (const base of bases) {
    for (const headerOffset of [0x7FC0, 0xFFC0]) {
      const off = base + headerOffset;
      if (off + 32 > bytes.length) continue;

      const checksum = bytes[off + 0x1e] | (bytes[off + 0x1f] << 8);
      const complement = bytes[off + 0x1c] | (bytes[off + 0x1d] << 8);
      const valid = (checksum ^ complement) === 0xffff;
      const title = readTitle(bytes, off);
      const candidate = { title, mapping: bytes[off + 0x15], valid, offset: off };

      if (!best) best = candidate;
      else if (valid && !best.valid) best = candidate;
      else if (valid === best.valid && candidate.title.length > best.title.length) best = candidate;
    }
  }

  return best || { title: "", mapping: 0, valid: false, offset: 0 };
}

function readTitle(bytes, off) {
  let out = "";
  for (let i = 0; i < 21; i++) {
    const code = bytes[off + i];
    out += code >= 0x20 && code < 0x7f ? String.fromCharCode(code) : " ";
  }
  return out.replace(/\s+/g, " ").trim();
}

export function titleFromFileName(name) {
  const base = name
    .replace(/\.[^.]+$/, "")
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base || name;
}
