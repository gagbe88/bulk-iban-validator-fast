// Fastest bulk IBAN checksum validator for the make.fun contest
// u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.
//
// One pass over the input bytes. No string splitting, no regular expressions
// and no per-line string allocation: a line is a byte range, and every answer
// byte is written straight into one preallocated output buffer.
//
// Two lookup tables carry the whole per-character job:
//   CLASS_BY_BYTE[byte] is 0..9 for a digit, 10..35 for a letter (A-Z or a-z,
//     already the IBAN value) and 128 for any other byte.
//   NEXT_REMAINDER[(remainder << 8) | classOfByte] is the new mod 97
//     remainder: a digit d means remainder * 10 + d, a letter value v means
//     remainder * 100 + v, which is what the ISO 13616 expansion does. So one
//     table load folds one character into the running remainder.
//
// The line is handled in two loops. The first collects the first four
// non-space characters; the second folds the rest of the line. The first four
// are held back and folded at the end of the line, which is the brief's
// "move the first four characters to the end" rule. A line whose first four
// characters cannot be letters, letters, digits, digits skips the second loop
// entirely and only scans for its line feed, because no checksum work can make
// it valid.
//
// The output buffer is sized at 11 bytes per input byte: an answer is at most
// 11 bytes ("XX INVALID\n") and a line is at least one byte (its line feed),
// so the buffer always fits, and it is trimmed to the bytes actually written
// before the single writeFileSync.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const SPACE = 32;
const LINE_FEED = 10;
const X_CODE = 88;

// Byte class: 0..9 digit, 10..35 letter value, 128 anything else.
const CLASS_BY_BYTE = new Uint8Array(256).fill(128);
for (let digit = 0; digit <= 9; digit++) CLASS_BY_BYTE[48 + digit] = digit;
for (let letter = 0; letter < 26; letter++) {
  CLASS_BY_BYTE[65 + letter] = 10 + letter;
  CLASS_BY_BYTE[97 + letter] = 10 + letter;
}

// Remainder step, indexed by (remainder << 8) | byte class.
const NEXT_REMAINDER = new Uint8Array(97 * 256);
for (let remainder = 0; remainder < 97; remainder++) {
  for (let digit = 0; digit <= 9; digit++) {
    NEXT_REMAINDER[(remainder << 8) | digit] = (remainder * 10 + digit) % 97;
  }
  for (let letterValue = 10; letterValue <= 35; letterValue++) {
    NEXT_REMAINDER[(remainder << 8) | letterValue] = (remainder * 100 + letterValue) % 97;
  }
}

function validateAll(inputBytes) {
  const inputLength = inputBytes.length;
  const answers = Buffer.allocUnsafe(inputLength * 11 + 64);
  let answerEnd = 0;
  let cursor = 0;

  while (cursor < inputLength) {
    // First loop: the first four non-space characters of this line.
    let firstClass = 0;
    let secondClass = 0;
    let thirdClass = 0;
    let fourthClass = 0;
    let headLength = 0;
    let lineFinished = false;

    while (headLength < 4) {
      if (cursor >= inputLength) {
        lineFinished = true;
        break;
      }
      const byte = inputBytes[cursor];
      cursor++;
      if (byte === LINE_FEED) {
        lineFinished = true;
        break;
      }
      if (byte === SPACE) continue;
      const byteClass = CLASS_BY_BYTE[byte];
      if (headLength === 0) firstClass = byteClass;
      else if (headLength === 1) secondClass = byteClass;
      else if (headLength === 2) thirdClass = byteClass;
      else fourthClass = byteClass;
      headLength++;
    }

    const headIsWellFormed =
      headLength === 4 &&
      firstClass >= 10 && firstClass <= 35 &&
      secondClass >= 10 && secondClass <= 35 &&
      thirdClass <= 9 && fourthClass <= 9;

    let valid = 0;
    if (headIsWellFormed) {
      // Second loop: the rest of the line, folded into the remainder.
      let remainder = 0;
      let classBits = 0;
      let length = 4;
      while (cursor < inputLength) {
        const byte = inputBytes[cursor];
        cursor++;
        if (byte === LINE_FEED) break;
        if (byte === SPACE) continue;
        const byteClass = CLASS_BY_BYTE[byte];
        remainder = NEXT_REMAINDER[(remainder << 8) | byteClass];
        classBits |= byteClass;
        length++;
      }
      if (classBits < 128 && length >= 15 && length <= 34) {
        remainder = NEXT_REMAINDER[(remainder << 8) | firstClass];
        remainder = NEXT_REMAINDER[(remainder << 8) | secondClass];
        remainder = NEXT_REMAINDER[(remainder << 8) | thirdClass];
        remainder = NEXT_REMAINDER[(remainder << 8) | fourthClass];
        if (remainder === 1) valid = 1;
      }
    } else if (!lineFinished) {
      while (cursor < inputLength && inputBytes[cursor] !== LINE_FEED) cursor++;
      if (cursor < inputLength) cursor++;
    }

    let countryFirst = X_CODE;
    let countrySecond = X_CODE;
    if (
      headLength >= 2 &&
      firstClass >= 10 && firstClass <= 35 &&
      secondClass >= 10 && secondClass <= 35
    ) {
      countryFirst = firstClass + 55;
      countrySecond = secondClass + 55;
    }

    answers[answerEnd] = countryFirst;
    answers[answerEnd + 1] = countrySecond;
    answers[answerEnd + 2] = SPACE;
    if (valid === 1) {
      answers[answerEnd + 3] = 86; // V
      answers[answerEnd + 4] = 65; // A
      answers[answerEnd + 5] = 76; // L
      answers[answerEnd + 6] = 73; // I
      answers[answerEnd + 7] = 68; // D
      answers[answerEnd + 8] = LINE_FEED;
      answerEnd += 9;
    } else {
      answers[answerEnd + 3] = 73; // I
      answers[answerEnd + 4] = 78; // N
      answers[answerEnd + 5] = 86; // V
      answers[answerEnd + 6] = 65; // A
      answers[answerEnd + 7] = 76; // L
      answers[answerEnd + 8] = 73; // I
      answers[answerEnd + 9] = 68; // D
      answers[answerEnd + 10] = LINE_FEED;
      answerEnd += 11;
    }
  }

  return answers.subarray(0, answerEnd);
}

// The grader mounts the case at /input and reads /output; a plain input/ and
// output/ pair beside the working directory stands in when /input is absent,
// for local runs.
const mountedInputDirectory = '/input';
const usingMount = existsSync(mountedInputDirectory);
const inputDirectory = usingMount ? mountedInputDirectory : 'input';
const outputDirectory = usingMount ? '/output' : 'output';

const caseFileName = readdirSync(inputDirectory)[0];
const caseStem = caseFileName.endsWith('.in') ? caseFileName.slice(0, -3) : caseFileName;
mkdirSync(outputDirectory, { recursive: true });
writeFileSync(`${outputDirectory}/${caseStem}.out`, validateAll(readFileSync(`${inputDirectory}/${caseFileName}`)));
