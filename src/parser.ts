export interface SvdEnumeratedValue {
  name: string;
  value: number;
  description?: string;
}

export interface SvdField {
  name: string;
  lsb: number;
  width: number;
  access?: string;
  description?: string;
  enumeratedValues?: SvdEnumeratedValue[];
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

interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    switch (e) {
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      case 'apos': return "'";
      default: return m;
    }
  });
}

function parseXml(src: string): XmlNode {
  let pos = 0;
  const len = src.length;
  const nameRe = /[A-Za-z_][A-Za-z0-9_.:-]*/y;

  function error(msg: string): never {
    throw new Error(`Invalid XML at offset ${pos}: ${msg}`);
  }
  function skipMisc(): void {
    for (;;) {
      if (src.startsWith('<!--', pos)) {
        const end = src.indexOf('-->', pos + 4);
        if (end < 0) error('unterminated comment');
        pos = end + 3;
        continue;
      }
      if (src.startsWith('<?', pos)) {
        const end = src.indexOf('?>', pos + 2);
        if (end < 0) error('unterminated processing instruction');
        pos = end + 2;
        continue;
      }
      if (src.startsWith('<![CDATA[', pos)) break;
      if (src.startsWith('<!', pos)) {
        const end = src.indexOf('>', pos + 2);
        if (end < 0) error('unterminated declaration');
        pos = end + 1;
        continue;
      }
      break;
    }
  }
  function skipWs(): void {
    while (pos < len && /\s/.test(src[pos])) pos++;
  }
  function parseName(): string {
    nameRe.lastIndex = pos;
    const m = nameRe.exec(src);
    if (!m) error('expected element or attribute name');
    pos += m[0].length;
    return m[0];
  }
  function parseAttrs(): Record<string, string> {
    const attrs: Record<string, string> = {};
    for (;;) {
      skipWs();
      if (pos >= len || src[pos] === '/' || src[pos] === '>') break;
      const name = parseName();
      skipWs();
      if (src[pos] !== '=') error('expected = in attribute');
      pos++;
      skipWs();
      const quote = src[pos];
      if (quote !== '"' && quote !== "'") error('expected quoted attribute value');
      pos++;
      const end = src.indexOf(quote, pos);
      if (end < 0) error('unterminated attribute value');
      attrs[name] = decodeEntities(src.slice(pos, end));
      pos = end + 1;
    }
    return attrs;
  }
  function parseElement(): XmlNode | null {
    skipMisc();
    if (pos >= len || src[pos] !== '<') return null;
    pos++;
    const name = parseName();
    const attrs = parseAttrs();
    skipMisc();
    if (src.startsWith('/>', pos)) {
      pos += 2;
      return { name, attrs, children: [], text: '' };
    }
    if (src[pos] !== '>') error('expected > after attributes');
    pos++;
    const node: XmlNode = { name, attrs, children: [], text: '' };
    parseChildren(node);
    return node;
  }
  function parseChildren(parent: XmlNode): void {
    let text = '';
    for (;;) {
      skipMisc();
      if (pos >= len) error(`unterminated <${parent.name}>`);
      if (src.startsWith('</', pos)) {
        pos += 2;
        const closeName = parseName();
        skipWs();
        if (src[pos] !== '>') error('expected > in closing tag');
        pos++;
        if (closeName !== parent.name) error(`mismatched closing tag </${closeName}> for <${parent.name}>`);
        parent.text = text;
        return;
      }
      if (src.startsWith('<![CDATA[', pos)) {
        const end = src.indexOf(']]>', pos + 9);
        if (end < 0) error('unterminated CDATA');
        text += src.slice(pos + 9, end);
        pos = end + 3;
        continue;
      }
      const child = parseElement();
      if (child) {
        parent.children.push(child);
      } else {
        const next = src.indexOf('<', pos);
        if (next < 0) {
          text += decodeEntities(src.slice(pos));
          pos = len;
        } else {
          text += decodeEntities(src.slice(pos, next));
          pos = next;
        }
      }
    }
  }

  const root: XmlNode = { name: '#root', attrs: {}, children: [], text: '' };
  while (pos < len) {
    skipMisc();
    if (pos >= len) break;
    if (src.startsWith('</', pos)) error('unexpected closing tag');
    const el = parseElement();
    if (el) {
      root.children.push(el);
    } else {
      const next = src.indexOf('<', pos);
      pos = next < 0 ? len : next;
    }
  }
  return root;
}

function childElements(node: XmlNode, name: string): XmlNode[] {
  return node.children.filter((c) => c.name === name);
}

function childElement(node: XmlNode, name: string): XmlNode | undefined {
  return node.children.find((c) => c.name === name);
}

function nodeText(node: XmlNode | undefined): string {
  if (!node) return '';
  let out = node.text;
  for (const c of node.children) out += nodeText(c);
  return out.replace(/\s+/g, ' ').trim();
}

function parseIntAuto(s?: string): number | undefined {
  if (!s) return undefined;
  const t = s.trim();
  if (/^0x/i.test(t)) return parseInt(t, 16);
  if (/^0b/i.test(t)) return parseInt(t.slice(2), 2);
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return undefined;
}

function parseFields(registerNode: XmlNode): SvdField[] {
  const fieldsNode = childElement(registerNode, 'fields');
  if (!fieldsNode) return [];
  const fields: SvdField[] = [];
  for (const f of childElements(fieldsNode, 'field')) {
    let lsb = parseIntAuto(nodeText(childElement(f, 'bitOffset')));
    let width = parseIntAuto(nodeText(childElement(f, 'bitWidth')));
    if (lsb === undefined) {
      const bitRange = nodeText(childElement(f, 'bitRange'));
      const brM = /\[(\d+)\s*:\s*(\d+)\]/.exec(bitRange);
      if (brM) {
        const msb = parseInt(brM[1], 10);
        lsb = parseInt(brM[2], 10);
        width = msb - lsb + 1;
      } else {
        const l = parseIntAuto(nodeText(childElement(f, 'lsb')));
        const msb = parseIntAuto(nodeText(childElement(f, 'msb')));
        if (l !== undefined && msb !== undefined) {
          lsb = l;
          width = msb - l + 1;
        }
      }
    }
    const evNode = childElement(f, 'enumeratedValues');
    let enumeratedValues: SvdField['enumeratedValues'];
    if (evNode) {
      const list = childElements(evNode, 'enumeratedValue')
        .map((ev) => ({
          name: nodeText(childElement(ev, 'name')) || '',
          value: parseIntAuto(nodeText(childElement(ev, 'value'))) ?? 0,
          description: nodeText(childElement(ev, 'description')) || undefined,
        }))
        .filter((e) => e.name);
      if (list.length) enumeratedValues = list;
    }
    fields.push({
      name: nodeText(childElement(f, 'name')) || 'FIELD',
      lsb: lsb ?? 0,
      width: width ?? 1,
      access: nodeText(childElement(f, 'access')) || undefined,
      description: nodeText(childElement(f, 'description')) || undefined,
      enumeratedValues,
    });
  }
  fields.sort((a, b) => b.lsb - a.lsb);
  return fields;
}

function parseRegister(registerNode: XmlNode, offsetBase: number, namePrefix: string): SvdRegister {
  const rawName = nodeText(childElement(registerNode, 'name')) || 'REG';
  const name = namePrefix ? `${namePrefix}_${rawName}` : rawName;
  const offset = offsetBase + (parseIntAuto(nodeText(childElement(registerNode, 'addressOffset'))) ?? 0);
  return {
    name,
    offset,
    size: parseIntAuto(nodeText(childElement(registerNode, 'size'))) ?? 32,
    access: nodeText(childElement(registerNode, 'access')) || undefined,
    resetValue: parseIntAuto(nodeText(childElement(registerNode, 'resetValue'))),
    description: nodeText(childElement(registerNode, 'description')) || undefined,
    fields: parseFields(registerNode),
  };
}

function parseRegisterContainer(container: XmlNode, offsetBase: number, namePrefix: string): SvdRegister[] {
  const regs: SvdRegister[] = [];
  for (const child of container.children) {
    if (child.name === 'register') {
      regs.push(parseRegister(child, offsetBase, namePrefix));
    } else if (child.name === 'cluster') {
      regs.push(...parseCluster(child, offsetBase, namePrefix));
    } else if (child.name === 'dim') {
      regs.push(...parseDim(child, offsetBase, namePrefix));
    }
  }
  return regs;
}

function parseDim(dimNode: XmlNode, offsetBase: number, namePrefix: string): SvdRegister[] {
  const out: SvdRegister[] = [];
  const indexes = childElements(dimNode, 'index').map((n) => nodeText(n)).filter(Boolean);
  if (!indexes.length) return out;
  const stride = parseIntAuto(nodeText(childElement(dimNode, 'dimIndex'))) ?? 1;
  for (const child of dimNode.children) {
    if (child.name !== 'register') continue;
    const tmpl = parseRegister(child, offsetBase, namePrefix);
    const elemBytes = Math.ceil((tmpl.size || 32) / 8);
    for (const iv of indexes) {
      const ivNum = parseIntAuto(iv) ?? 0;
      out.push({ ...tmpl, name: `${tmpl.name}[${iv}]`, offset: tmpl.offset + ivNum * stride * elemBytes });
    }
  }
  return out;
}

function parseCluster(clusterNode: XmlNode, parentOffset: number, parentPrefix: string): SvdRegister[] {
  const clusterOffset = parentOffset + (parseIntAuto(nodeText(childElement(clusterNode, 'addressOffset'))) ?? 0);
  const clusterName = nodeText(childElement(clusterNode, 'name')) || 'CLUSTER';
  const prefix = parentPrefix ? `${parentPrefix}_${clusterName}` : clusterName;
  return parseRegisterContainer(clusterNode, clusterOffset, prefix);
}

function parseOwnPeripheral(node: XmlNode): { peripheral: SvdPeripheral; ownRegisters: SvdRegister[]; derivedFrom: string[] } {
  const name = nodeText(childElement(node, 'name')) || 'UNKNOWN';
  const registersNode = childElement(node, 'registers');
  const ownRegisters = registersNode ? parseRegisterContainer(registersNode, 0, '') : [];
  const derivedFrom = (node.attrs.derivedFrom || '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    peripheral: {
      name,
      baseAddress: parseIntAuto(nodeText(childElement(node, 'baseAddress'))) ?? 0,
      description: nodeText(childElement(node, 'description')) || undefined,
      registers: [],
    },
    ownRegisters,
    derivedFrom,
  };
}

function mergeRegisters(base: SvdRegister[], overlay: SvdRegister[]): SvdRegister[] {
  const byName = new Map<string, SvdRegister>();
  const order: string[] = [];
  for (const r of base) {
    if (!byName.has(r.name)) order.push(r.name);
    byName.set(r.name, r);
  }
  for (const r of overlay) {
    if (!byName.has(r.name)) order.push(r.name);
    byName.set(r.name, r);
  }
  return order.map((n) => byName.get(n)!);
}

export function parseSvd(xml: string): ParsedSvd {
  const doc = parseXml(xml);
  const device = doc.children.find((c) => c.name === 'device') ?? doc.children[0];
  if (!device) throw new Error('No <device> element found');

  const deviceName = nodeText(childElement(device, 'name')) || 'Device';
  const peripheralsNode = childElement(device, 'peripherals');
  const peripheralNodes = peripheralsNode
    ? childElements(peripheralsNode, 'peripheral')
    : childElements(device, 'peripheral');

  const own = peripheralNodes.map(parseOwnPeripheral);
  const byName = new Map(own.map((o) => [o.peripheral.name, o]));
  const resolved = new Map<string, SvdRegister[]>();
  const resolving = new Set<string>();

  function resolveRegisters(name: string): SvdRegister[] {
    const cached = resolved.get(name);
    if (cached) return cached;
    if (resolving.has(name)) return [];
    const entry = byName.get(name);
    if (!entry) return [];
    resolving.add(name);
    let regs: SvdRegister[] = [];
    for (const dep of entry.derivedFrom) {
      regs = mergeRegisters(regs, resolveRegisters(dep));
    }
    regs = mergeRegisters(regs, entry.ownRegisters);
    resolving.delete(name);
    resolved.set(name, regs);
    return regs;
  }

  const peripherals: SvdPeripheral[] = own.map((entry) => {
    const registers = resolveRegisters(entry.peripheral.name).slice().sort((a, b) => a.offset - b.offset || a.name.localeCompare(b.name));
    let description = entry.peripheral.description;
    if (!description) {
      for (const dep of entry.derivedFrom) {
        const depEntry = byName.get(dep);
        if (depEntry?.peripheral.description) {
          description = depEntry.peripheral.description;
          break;
        }
      }
    }
    return { ...entry.peripheral, description, registers };
  });

  return { deviceName, peripherals };
}

export interface SvdDiff {
  addedPeripherals: string[];
  removedPeripherals: string[];
  changed: { name: string; addedRegs: string[]; removedRegs: string[]; changedRegs: string[] }[];
}

export function diffSvd(current: ParsedSvd, baseline: ParsedSvd): SvdDiff {
  const curMap = new Map(current.peripherals.map((p) => [p.name, p]));
  const baseMap = new Map(baseline.peripherals.map((p) => [p.name, p]));
  const addedPeripherals = [...curMap.keys()].filter((n) => !baseMap.has(n));
  const removedPeripherals = [...baseMap.keys()].filter((n) => !curMap.has(n));
  const changed: SvdDiff['changed'] = [];
  for (const [name, cp] of curMap) {
    const bp = baseMap.get(name);
    if (!bp) continue;
    const cr = new Map(cp.registers.map((r) => [r.name, r]));
    const br = new Map(bp.registers.map((r) => [r.name, r]));
    const addedRegs = [...cr.keys()].filter((n) => !br.has(n));
    const removedRegs = [...br.keys()].filter((n) => !cr.has(n));
    const changedRegs = [...cr.keys()].filter((n) => {
      const a = cr.get(n)!;
      const b = br.get(n);
      return !!b && (a.offset !== b.offset || a.size !== b.size || a.resetValue !== b.resetValue);
    });
    if (addedRegs.length || removedRegs.length || changedRegs.length) {
      changed.push({ name, addedRegs, removedRegs, changedRegs });
    }
  }
  return { addedPeripherals, removedPeripherals, changed };
}
