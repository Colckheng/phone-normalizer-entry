# Fastest Phone Normalizer

Turns messy phone numbers into E.164, one per line:

| Input | Output |
| --- | --- |
| `(415) 555-2671` | `+14155552671` |
| `+44 (0)20 7946 0958` | `+442079460958` |
| `0049 30 901820 ext. 12` | `+4930901820` |
| `hello` | `INVALID` |

Entry point: `main.ts` (run with `node main.ts`, Node.js 22). `main.ts` is a
single line, `import "./main.mjs";`, and all logic lives in `main.mjs`.

## I/O

Reads the only file in the input directory (`MAKEFUN_INPUT_DIR`, default
`/input`) and writes one output line per input line to the output directory
(`MAKEFUN_OUTPUT_DIR`, default `/output`) with the same base name and a `.out`
extension. Output lines are `+<digits>` in E.164 form or `INVALID`. Exit code
is 0 on success.

## Rules Summary

1. **Extension**: the first ASCII letter or `#` starts a tail that must be a
   marker (`x`, `ext`, `ext.`, `extension`, `#`, any case mix), optional
   spaces/tabs, 1–6 digits, optional spaces/tabs, then end of line. A valid
   tail is dropped; anything else is `INVALID`.
2. **Characters**: the number part may contain digits, one `+`, and noise
   (space, tab, `-`, `.`, `/`, `(`, `)`). A second `+` or a `+` after any
   digit is `INVALID`; noise is removed; at least one digit is required.
3. **International prefix**: a `+` means as-is; otherwise `00` or `011` are
   dropped once; other leading `0` is `INVALID`; exactly ten digits starting
   2–9 are immediately North American `+1` + digits; any other no-`+` input is
   treated as if it began with `+`.
4. **Calling code**: must be one of the 46 listed codes (1, 20, 27, 30, 31,
   32, 33, 34, 39, 40, 41, 44, 45, 46, 47, 48, 49, 51, 52, 55, 56, 60, 61, 64,
   65, 66, 81, 82, 84, 86, 90, 91, 92, 94, 212, 234, 254, 351, 353, 380, 420,
   852, 886, 966, 971, 972).
5. **Trunk prefix**: for codes with trunk `0`, drop exactly one leading `0`
   from the national part, unconditionally.
6. **National number**: length must be exactly one of the lengths allowed for
   the code, must not start with `0` except Italy (`+39`, kept), and under
   `+1` must start with 2–9.
7. **Answer**: `+` followed by calling code and national number.

## Approach

- `main.mjs` imports only `node:fs`. It reads the input as a raw `Buffer`,
  scans bytes directly (no per-line strings, no regular expressions), and
  writes a preallocated output `Buffer` with a grow check.
- A 256-entry byte class table maps ASCII bytes to digit values, noise, `+`,
  extension-start bytes, and invalid bytes.
- Digits are collected into a reused `Uint8Array`. The extension tail is
  validated byte-wise once its first letter or `#` is seen.
- Calling-code lookup uses a precomputed 1000-entry `Uint16Array` built at
  startup from a readable 46-entry table. Each packed entry stores the code
  length, trunk flag, leading-zero exception, and a bitmask of allowed national
  lengths, so the hot per-line path has no Map or object lookups.
- Output bytes are written directly into the output buffer, including the
  fixed `INVALID\n` sequence.

## Benchmark

Input: `p1-practice` (52,000 lines, ~1 MB), full process time including Node
startup (median of runs, wall clock `spawnSync` harness):

| Measurement | Median |
| --- | --- |
| Do-nothing `node -e` control | 38.94 ms |
| `node main.ts` (final) | 87.20 ms |
| Net over control | 48.26 ms |

For reference, the initial working version measured 94.33 ms for
`node main.ts` against a 39.12 ms control (net 55.21 ms); extracting the hot
byte-loop helpers and adding the byte class table reduced the in-process loop
from about 17.5 ms to about 12.5 ms.

## License

MIT — see `LICENSE`.


[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/Colckheng/phone-normalizer-entry/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/Colckheng/phone-normalizer-entry/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
