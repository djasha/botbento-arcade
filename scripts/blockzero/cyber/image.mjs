// Lossless intermediates for the encoder, and decoding through Pillow.
import { deflateSync, crc32 } from "node:zlib";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

export function png(path, width, height, data, channels = data.length / width / height) {
  const row = width * channels, raw = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * row, row).copy(raw, y * (row + 1) + 1);
  const chunk = (type, body) => { const b = Buffer.alloc(12 + body.length); b.writeUInt32BE(body.length); b.write(type, 4, "latin1"); body.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + body.length)), 8 + body.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = [0, 0, 4, 2, 6][channels];
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 4 })), chunk("IEND", Buffer.alloc(0))]));
}
const PIL = "import sys;from PIL import Image;i=Image.open(sys.argv[1]).convert('RGBA');o=sys.stdout.buffer;o.write(i.width.to_bytes(4,'little')+i.height.to_bytes(4,'little')+i.tobytes())";
export function decode(source) {
  if (typeof source !== "string") { const dir = mkdtempSync(join(tmpdir(), "chart-")), file = join(dir, "chart.webp"); try { writeFileSync(file, source); return decode(file); } finally { rmSync(dir, { recursive: true }); } }
  const raw = execFileSync("python3", ["-c", PIL, source], { maxBuffer: 1 << 29 }), width = raw.readUInt32LE(0), height = raw.readUInt32LE(4);
  return { width, height, size: width, data: new Uint8Array(raw.subarray(8)) };
}
export const webp = (from, to, ...options) => execFileSync("cwebp", ["-quiet", "-m", "6", "-q", "82", ...options, from, "-o", to]);
