# SvdMap — CMSIS-SVD Peripheral Viewer

![SvdMap Preview](https://raw.githubusercontent.com/Mo-Hakeem/svdmap-svd/main/screenshots/preview.png)

Browse MCU peripherals, absolute register addresses, reset values, and bitfields from **CMSIS-SVD** (`.svd`) files right inside VS Code.

---

## Key Features

- **Searchable Peripherals Sidebar** — quickly filter peripherals and registers across large 50,000+ line vendor `.svd` files (supports `derivedFrom` peripherals).
- **Register Map** — shows absolute address (`baseAddress + addressOffset`), offset, reset value, access (`read-write`, `read-only`, `write-only`), and description.
- **Expandable Bitfields** — click any register row to expand its bitfields with `[MSB:LSB]` bit ranges, access, and descriptions.
- **Click-to-Copy & Raw XML Toggle** — click any peripheral base address or register address to copy it, or switch to **Open Raw XML**.

---

## EmbeddedMap Suite

Part of the **EmbeddedMap Pack** (`MohamedHakeem.embeddedmap-pack`):
- **HexMap** (`hexmap-viewer`) · **LinkMap** (`linkmap-ld`) · **MemMap** (`ldmap-syntax`) · **ElfMap** (`elfmap-viewer`) · **LinMap** (`ldf-syntax-analyzer`) · **CanMap** (`canmap-dbc`) · **StackMap** (`stackmap-su`) · **SvdMap** (`svdmap-svd`)

## License

MIT — see [LICENSE](LICENSE).
