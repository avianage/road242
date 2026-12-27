// Draws the app icons. Run with `npm run icons` after changing the shape or colours.
import sharp from "sharp";

const INK = "#1b1f22";

/** A highway milestone. `scale` leaves room for Android to crop the maskable icon. */
function icon(scale: number): Buffer {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
    <rect width="512" height="512" fill="${INK}"/>
    <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
      <path d="M96 456V216a160 160 0 0 1 320 0v240z" fill="#fff"/>
      <path d="M96 224v-8a160 160 0 0 1 320 0v8z" fill="#f6b913"/>
      <g fill="none" stroke="${INK}" stroke-width="36" stroke-linecap="square" stroke-linejoin="miter">
        <path d="M208 392V278l-68 76h92"/>
        <path d="M282 300c0-32 76-34 76 6 0 34-74 50-74 86h78"/>
      </g>
    </g>
  </svg>`);
}

const files: [string, number, number][] = [
  ["icon-192.png", 192, 0.92],
  ["icon-512.png", 512, 0.92],
  ["icon-maskable-512.png", 512, 0.68],
  ["apple-touch-icon.png", 180, 0.82],
];
for (const [name, size, scale] of files) {
  await sharp(icon(scale)).resize(size, size).png().toFile(`public/${name}`);
}
