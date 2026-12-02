
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const [inputArg, outputArg, chunkArg = '100000'] = process.argv.slice(2);

if (!inputArg || !outputArg) {
  console.log('Usage: node sort.js input.txt output.txt [chunkSize]');
  process.exit(1);
}

const input = path.resolve(inputArg);
const output = path.resolve(outputArg);
const CHUNK_SIZE = Number(chunkArg);

if (!fs.existsSync(input)) {
  console.error('Input file does not exist.');
  process.exit(1);
}

if (input === output) {
  console.error('Input and output files must be different.');
  process.exit(1);
}

if (!Number.isSafeInteger(CHUNK_SIZE) || CHUNK_SIZE < 1) {
  console.error('Invalid chunk size.');
  process.exit(1);
}

const tempDir = `${output}.temp-${process.pid}`;

function toNumber(ip) {
  const parts = ip.split('.');

  if (parts.length !== 4) {
    throw new Error(`Invalid IP address: ${ip}`);
  }

  let number = 0;

  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      throw new Error(`Invalid IP address: ${ip}`);
    }

    const value = Number(part);

    if (value < 0 || value > 255) {
      throw new Error(`Invalid IP address: ${ip}`);
    }

    number = number * 256 + value;
  }

  return number;
}

function toIP(number) {
  const d = number % 256;
  number = Math.floor(number / 256);

  const c = number % 256;
  number = Math.floor(number / 256);

  const b = number % 256;
  const a = Math.floor(number / 256);

  return `${a}.${b}.${c}.${d}`;
}

function createReader(file) {
  const stream = fs.createReadStream(file);

  const rl = readline.createInterface({
    input: stream,
    crlfDelay: Infinity
  });

  return {
    iterator: rl[Symbol.asyncIterator](),
    close: () => {
      rl.close();
      stream.destroy();
    }
  };
}

async function writeLines(file, lines) {
  const fd = fs.openSync(file, 'w');
  let text = '';

  try {
    for await (const line of lines) {
      text += line + '\n';

      if (text.length >= 1024 * 1024) {
        const buffer = Buffer.from(text);
        let offset = 0;

        while (offset < buffer.length) {
          offset += fs.writeSync(
            fd,
            buffer,
            offset,
            buffer.length - offset
          );
        }

        text = '';
      }
    }

    if (text.length > 0) {
      const buffer = Buffer.from(text);
      let offset = 0;

      while (offset < buffer.length) {
        offset += fs.writeSync(
          fd,
          buffer,
          offset,
          buffer.length - offset
        );
      }
    }
  } finally {
    fs.closeSync(fd);
  }
}

async function splitAndSort() {
  const reader = createReader(input);
  const numbers = new Uint32Array(CHUNK_SIZE);

  let count = 0;
  let partNumber = 0;
  const files = [];

  try {
    for await (const line of {
      [Symbol.asyncIterator]: () => reader.iterator
    }) {
      numbers[count++] = toNumber(line);

      if (count === CHUNK_SIZE) {
        files.push(await saveChunk(numbers, count, partNumber++));
        count = 0;
      }
    }

    if (count > 0) {
      files.push(await saveChunk(numbers, count, partNumber++));
    }
  } finally {
    reader.close();
  }

  return files;
}

async function saveChunk(numbers, count, index) {
  const chunk = numbers.subarray(0, count);
  chunk.sort();

  let previous = -1;

  async function* lines() {
    for (const number of chunk) {
      if (number !== previous) {
        yield toIP(number);
        previous = number;
      }
    }
  }

  const file = path.join(tempDir, `part-${index}.txt`);
  await writeLines(file, lines());

  return file;
}

async function mergeTwo(fileA, fileB, outputFile) {
  const readerA = createReader(fileA);
  const readerB = createReader(fileB);

  async function next(reader) {
    const result = await reader.iterator.next();
    return result.done ? null : toNumber(result.value);
  }

  async function* mergedLines() {
    let a = await next(readerA);
    let b = await next(readerB);
    let previous = -1;

    while (a !== null || b !== null) {
      let current;

      if (b === null || (a !== null && a <= b)) {
        current = a;
        a = await next(readerA);
      } else {
        current = b;
        b = await next(readerB);
      }

      if (current !== previous) {
        yield toIP(current);
        previous = current;
      }
    }
  }

  try {
    await writeLines(outputFile, mergedLines());
  } finally {
    readerA.close();
    readerB.close();
  }
}

async function mergeAll(files) {
  let currentFiles = files;
  let round = 0;

  while (currentFiles.length > 1) {
    const nextFiles = [];

    for (let i = 0; i < currentFiles.length; i += 2) {
      if (i + 1 >= currentFiles.length) {
        nextFiles.push(currentFiles[i]);
        continue;
      }

      const mergedFile = path.join(
        tempDir,
        `merge-${round}-${nextFiles.length}.txt`
      );

      await mergeTwo(
        currentFiles[i],
        currentFiles[i + 1],
        mergedFile
      );

      fs.unlinkSync(currentFiles[i]);
      fs.unlinkSync(currentFiles[i + 1]);

      nextFiles.push(mergedFile);
    }

    currentFiles = nextFiles;
    round++;
  }

  return currentFiles[0];
}

async function main() {
  try {
    fs.mkdirSync(tempDir);

    console.log('1. Splitting and sorting chunks...');

    const chunks = await splitAndSort();

    console.log(`Created ${chunks.length} sorted chunks.`);

    if (chunks.length === 0) {
      fs.writeFileSync(output, '');
    } else {
      console.log('2. Merging chunks and removing duplicates...');

      const finalFile = await mergeAll(chunks);

      fs.renameSync(finalFile, output);
    }

    fs.rmSync(tempDir, { recursive: true, force: true });

    console.log('3. Sorting completed!');
    console.log(`Output: ${output}`);
    console.log(`Current memory usage: ${Math.round(process.memoryUsage().rss / 1024 / 1024)} MB`);
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    console.error('Error:', error.message);
    process.exitCode = 1;
  }
}

main();

