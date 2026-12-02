const fs = require('fs');
const [out, countArg] = process.argv.slice(2);
if (!out || !countArg) { console.error('node generate.js <out.txt> <count>'); process.exit(1); }
const total = Number(countArg);
const ws = fs.createWriteStream(out);
let written = 0;

function write() {
  let ok = true;
  while (written < total && ok) {
    let s = '';
    const n = Math.min(100000, total - written);
    for (let i = 0; i < n; i++) {
      const v = (Math.random() * 4294967296) >>> 0;
      s += `${v >>> 24}.${(v >>> 16) & 255}.${(v >>> 8) & 255}.${v & 255}\n`;
    }
    written += n;
    ok = ws.write(s);
  }
  if (written < total) ws.once('drain', write); else ws.end();
}
write();
ws.on('finish', () => console.log(`Done: ${written} lines -> ${out}`));
