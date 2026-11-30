export interface SvdField {
  name: string;
  lsb: number;
  width: number;
  access?: string;
  description?: string;
}

export interface SvdRegister {
  name: string;
  offset: number;
  size: number;
  access?: string;
  resetValue?: number;
  description?: string;
  fields: SvdField[];
}

export interface SvdPeripheral {
  name: string;
  baseAddress: number;
  description?: string;
  registers: SvdRegister[];
}

export interface ParsedSvd {
  deviceName: string;
  peripherals: SvdPeripheral[];
}

function tagText(xml: string, tag: string): string | undefined {
  const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(xml);
  return m ? m[1].replace(/\s+/g, ' ').trim() : undefined;
}

function parseIntAuto(s?: string): number | undefined {
  if (!s) return undefined;
  const t = s.trim();
  if (/^0x/i.test(t)) return parseInt(t, 16);
  if (/^0b/i.test(t)) return parseInt(t.slice(2), 2);
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return undefined;
}

function extractTags(xml: string, tag: string): { attrs: string; body: string }[] {
  const out: { attrs: string; body: string }[] = [];
  const re = new RegExp(`<${tag}(\\b[^>]*)>([\\s\\S]*?)</${tag}>`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    out.push({ attrs: m[1], body: m[2] });
  }
  return out;
}

export function parseSvd(xml: string): ParsedSvd {
  const deviceName = tagText(xml, 'name') || 'Device';
  const rawPeriphs = extractTags(xml, 'peripheral');
  const periphMap = new Map<string, SvdPeripheral>();
  const peripherals: SvdPeripheral[] = [];

  for (const p of rawPeriphs) {
    const name = tagText(p.body, 'name') || 'UNKNOWN';
    const baseAddress = parseIntAuto(tagText(p.body, 'baseAddress')) ?? 0;
    const derivedM = /derivedFrom="([^"]+)"/i.exec(p.attrs);
    const derived = derivedM ? periphMap.get(derivedM[1]) : undefined;
    const description = tagText(p.body, 'description') ?? derived?.description;

    let registers: SvdRegister[] = [];
    if (derived && extractTags(p.body, 'register').length === 0) {
      registers = derived.registers;
    } else {
      for (const r of extractTags(p.body, 'register')) {
        const rName = tagText(r.body, 'name') || 'REG';
        const offset = parseIntAuto(tagText(r.body, 'addressOffset')) ?? 0;
        const size = parseIntAuto(tagText(r.body, 'size')) ?? 32;
        const access = tagText(r.body, 'access');
        const resetValue = parseIntAuto(tagText(r.body, 'resetValue'));
        const rDesc = tagText(r.body, 'description');
        const fields: SvdField[] = [];
        for (const f of extractTags(r.body, 'field')) {
          const fName = tagText(f.body, 'name') || 'FIELD';
          let lsb = parseIntAuto(tagText(f.body, 'bitOffset'));
          let width = parseIntAuto(tagText(f.body, 'bitWidth'));
          if (lsb === undefined) {
            const br = tagText(f.body, 'bitRange');
            const brM = br ? /\[(\d+):(\d+)\]/.exec(br) : null;
            if (brM) {
              const msb = parseInt(brM[1], 10);
              lsb = parseInt(brM[2], 10);
              width = msb - lsb + 1;
            } else {
              const l = parseIntAuto(tagText(f.body, 'lsb'));
              const msb = parseIntAuto(tagText(f.body, 'msb'));
              if (l !== undefined && msb !== undefined) {
                lsb = l;
                width = msb - l + 1;
              }
            }
          }
          fields.push({
            name: fName,
            lsb: lsb ?? 0,
            width: width ?? 1,
            access: tagText(f.body, 'access'),
            description: tagText(f.body, 'description'),
          });
        }
        fields.sort((a, b) => b.lsb - a.lsb);
        registers.push({ name: rName, offset, size, access, resetValue, description: rDesc, fields });
      }
      registers.sort((a, b) => a.offset - b.offset);
    }

    const periph: SvdPeripheral = { name, baseAddress, description, registers };
    peripherals.push(periph);
    periphMap.set(name, periph);
  }

  return { deviceName, peripherals };
}
