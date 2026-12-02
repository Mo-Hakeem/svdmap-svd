# SvdMap (`svdmap-svd`) — Code & Feature Review (`v0.2.0`)

A technical review of **SvdMap — CMSIS-SVD Peripheral Viewer** (`svd_viewer_ext` v0.2.0) covering **code/UX findings** and **recommended new features**.

---

## 1. Findings (Bugs, Edge Cases & Improvements)

### 1.1 Custom XML parser mishandles `<![CDATA[...]]>` sections
- **Where:** `src/parser.ts` (`skipMisc`, lines 77–81)
- **What happens:** `src.startsWith('<!', pos)` consumes until the first `>` rather than `]]>`. Any `<![CDATA[...]]>` block inside vendor `<description>` tags is skipped, and if the CDATA body contains `>`, the remainder is parsed as malformed XML/text.
- **Fix:** Handle `<![CDATA[` explicitly until `]]>` and include its text content.

### 1.2 Missing core CMSIS-SVD features (`dim` arrays, register/field `derivedFrom`, inheritance, enums)
- **Where:** `src/parser.ts` (lines 195–202, 239–291)
- **What happens:**
  - `<dim>`, `<dimIncrement>`, and `<dimIndex>` are not parsed, so arrayed peripherals/clusters/registers (e.g., `CH[%s]`, `GPIO[A..K]`, `CCR%s`) collapse into a single unexpanded `%s` entry.
  - `derivedFrom` only works on `<peripheral>`, not `<register>`, `<cluster>`, or `<field>`.
  - Peripheral `<size>`/`<access>`/`<resetValue>` defaults, register-to-field `<access>` inheritance, `<enumeratedValues>`, and `#`-prefixed binary literals (`#0101`) are not handled.
- **Fix:** Expand `dim` arrays and support full CMSIS-SVD inheritance and `enumeratedValues`.

### 1.3 Attribute-escaping gap & `BigInt(NaN)` crash risk in webview
- **Where:** `src/webview.ts` (lines 78–79, 100, 112, 114)
- **What happens:**
  - `esc(s)` escapes `&`, `<`, `>`, but not `"` or `'`, so quotes inside `data-reg` / `data-copy` attributes can break attribute parsing.
  - `hex(n)` calls `BigInt(Math.trunc(n))` without checking `Number.isFinite(n)`, throwing `RangeError` if a value is `NaN`.
- **Fix:** Escape `"` (`&quot;`) and `'` (`&#39;`) in `esc(s)` and guard `hex(n)` with `Number.isFinite(n)`.

### 1.4 Filter & selection UX disconnects
- **Where:** `src/webview.ts` (lines 85–99)
- **What happens:** Filtering hides non-matching peripherals in `#sidebar`, yet `selectedIdx` stays on its old index, leaving an invisible peripheral selected. Search also skips descriptions and bitfield names/descriptions.
- **Fix:** Auto-select the first visible peripheral when the active one is filtered out, and include bitfield names/descriptions in search.

### 1.5 Minimal test coverage
- **Where:** `test/parser.test.js` (lines 1–2)
- **What happens:** Only 1 broad fixture test on `HeavyMCU.svd`; no unit tests for `derivedFrom` chains/cycles, nested `<cluster>` offsets, all three bitfield range syntaxes, or invalid XML errors.

---

## 2. Recommended New Features

1. **Full CMSIS-SVD Spec Support**: `<dim>/<dimIncrement>/<dimIndex>` expansion, `derivedFrom` on clusters/registers/fields, attribute inheritance, and `<enumeratedValues>` tables.
2. **Interactive 32-Bit Register Bit-Ruler & Value Decoder/Encoder**: Visual `[31:0]` bit-map bar + hex/binary input per register so engineers can paste a live register value (from GDB/RTT) to decode active bitfields/enums—or click bits to compose a hex mask/value.
3. **C/C++ CMSIS Macro & Bitmask Code Generator**: One-click copy of `_Pos`, `_Msk`, `(val << Pos) & Msk`, or volatile struct/pointer expressions from any register or bitfield row.
4. **Live Debug Session Peripheral Inspector**: Integrate with `vscode.debug` (DAP `readMemory` / Cortex-Debug) when paused at a breakpoint to read live peripheral registers and highlight changed bits.
5. **SVD Revision Diff & Address-Overlap Linter**: Compare two `.svd` files (silicon rev A vs B or MCU migration) and flag overlapping register/bitfield definitions.

---

## 3. Suggested Priority Order

| Priority | Item | Effort | Impact |
| :--- | :--- | :--- | :--- |
| **P0** | Fix `<![CDATA[...]]>`, attribute escaping, and `hex(NaN)` guard | Small | Stability & correctness |
| **P0** | Auto-select visible peripheral on filter + bitfield search | Small | Clean UX |
| **P1** | Support `<dim>` arrays, `derivedFrom` on regs/fields, & `enumeratedValues` | Medium | Unlocks real vendor SVDs (STM32/NXP/Nordic) |
| **P1** | Interactive `[31:0]` Bit-Ruler + Register Value Decoder/Encoder | Medium | Huge debugging utility |
| **P2** | C/C++ `_Pos`/`_Msk` code generator + expanded `test/parser.test.js` | Small–Medium | Daily firmware productivity |
| **P3** | Live `vscode.debug` `readMemory` peripheral view + SVD Diff | Large | Full debugger-grade SVD experience |
