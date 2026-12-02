// verify.js — ստուգում է, որ ֆայլը աճող է և կրկնակներ չկան
// Գործարկում՝ node verify.js output.txt
const fs = require('fs');
const readline = require('readline');

function ipToNumber(ip) {
  const [a, b, c, d] = ip.split('.').map(Number);
  return ((a * 256 + b) * 256 + c) * 256 + d;
}

async function main() {
  const lines = readline.createInterface({ input: fs.createReadStream(process.argv[2]) });
  let previous = -1;
  let count = 0;

  for await (const line of lines) {
    const current = ipToNumber(line);
    if (current <= previous) {
      console.log(`ՍԽԱԼ ${count + 1}-րդ տողում՝ ${line}`);
      return;
    }
    previous = current;
    count++;
  }
  console.log(`OK. ${count} տող, բոլորը աճող և եզակի։`);
}

main();
