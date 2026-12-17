# bulk-iban-validator-fast

Entry for the make.fun contest u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9, which asks for the fastest bulk IBAN checksum validator in Node.js. The entry reads the case file once as a Buffer and walks it a single time at the byte level, keeping two small lookup tables: one maps a byte to its IBAN value (0 to 9 for a digit, 10 to 35 for a letter, 128 for anything else) and one maps the running remainder plus that value straight to the next remainder mod 97, so one table load folds one character. The first four non-space characters of each line are held back and folded after the rest of the line, which is exactly the rule that moves the first four characters to the end, and a line whose first four characters are not letters then letters then digits then digits skips the checksum work and only scans for its line feed. Answers are written as bytes into one buffer sized at 11 bytes per input byte, then written out with a single call, so there is no string split, no regular expression and no per-line string allocation.

[![make.fun contest](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![contest rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/gagbe88/bulk-iban-validator-fast/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![contest reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/gagbe88/bulk-iban-validator-fast/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

## What it does

For every input line, spaces are dropped and letters are upper cased. If the first two remaining characters are not both ASCII letters the answer is XX INVALID. Otherwise the first two letters are the country code, and the line is valid when it is 15 to 34 characters long, matches the IBAN pattern of two letters, two digits and then letters or digits, and the number formed by moving the first four characters to the end and expanding letters to 10 through 35 is 1 mod 97.

## How it runs

Node.js 22, standard library only, plain JavaScript in main.ts. The program reads the only file in /input and writes /output/<id>.out, creating /output when needed. When /input does not exist it uses input/ and output/ beside the working directory, which is how the local runs below were made.

```
node main.ts
```

## The single pass

The input is read with one readFileSync and never turned into a string. Two tables do the work:

* CLASS_BY_BYTE, 256 bytes, holds 0 to 9 for a digit, 10 to 35 for a letter of either case, and 128 for every other byte.
* NEXT_REMAINDER, 97 times 256 bytes, holds the next remainder for a given remainder and byte class. A digit d gives remainder times 10 plus d, a letter value v gives remainder times 100 plus v, which is the ISO 13616 expansion done one character at a time with a single load instead of a division.

Each line is walked in two loops. The first collects the first four non-space characters into four registers. The second folds the rest of the line into the remainder, counts the length and ORs the byte classes so that one bit marks a byte outside A to Z and 0 to 9. At the line feed the four held back characters are folded in order, the length and pattern checks are read off the counters, and the answer is written as bytes. Lines whose first four characters cannot be letters, letters, digits, digits skip the second loop, since no checksum can make them valid.

The answer buffer is allocated at 11 bytes per input byte, which always fits because an answer is at most 11 bytes and every line costs at least its line feed, and it is trimmed to the bytes actually written before the single writeFileSync.

## Checks run

* The three public examples from the kit match byte for byte: ex1-brief (3 lines), ex2-edges (32 lines) and p1-practice (95,189 lines).
* 870,000 generated fuzz lines across four seeds, plus 246 hand built edge lines, plus 110,000 random lines of up to 70 characters and 100,000 empty lines, all match an independent slow reference written from the brief in Python that walks characters one by one, uses no tables and takes the remainder with a big integer.
* Also checked: an input with no final line feed, an empty input, and the mounted input and output directory path.

## Speed

Measured on this machine with Node 24, 15 runs per figure, median wall time for the whole process including Node start, on a 100,000 line case of 3.0 MB:

* this entry: about 92 ms wall and 127 to 133 ms of process CPU
* a do nothing Node program on the same case: about 63 ms wall and 75 ms of CPU
* a plain loop that only looks for line feeds over the same bytes: about 73 ms wall and 88 ms of CPU

So the validation itself costs roughly 25 to 30 ms of wall time per 100,000 lines beyond reading and writing the file. Of the two ways to fold a character, the remainder table measured faster than branch arithmetic with a modulo per character, 17.3 ms against 19.5 ms per 3.0 MB in an in process loop, so the table is what ships.

## License

MIT, see LICENSE.
