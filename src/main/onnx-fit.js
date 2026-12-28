// Newer 4-bit ONNX models describe their lookup tables in a way the engine Scorpion ships (ONNX Runtime 1.21, the last line with
// Intel Macs) refuses: GatherBlockQuantized with a "bits" attribute and the 4-bit numbers packed in bytes (uint8, two per byte).
// 1.21 wants the very same bytes called uint4, with the real width, and no "bits". Only those labels change; the weights stay as they are.
const FIELD = { graph: 7, node: 1, initializer: 5, nodeInput: 1, opType: 4, attribute: 5, attrName: 1, attrInt: 3, dims: 1, dataType: 2, tensorName: 8 };
const UINT8 = 2, INT8 = 3, UINT4 = 21, INT4 = 22;

function parse(buf) {
  const fields = [];
  let p = 0;
  const varint = () => {
    let r = 0n, s = 0n, x;
    do { if (p >= buf.length) throw new Error('This model file is cut off.'); x = buf[p++]; r |= BigInt(x & 127) << s; s += 7n; } while (x & 128);
    return r;
  };
  while (p < buf.length) {
    const start = p, key = Number(varint()), n = key >> 3, wire = key & 7;
    let v;
    if (wire === 0) v = varint();
    else if (wire === 1 || wire === 5) { v = buf.subarray(p, p + (wire === 1 ? 8 : 4)); p += v.length; }
    else if (wire === 2) { const len = Number(varint()); if (p + len > buf.length) throw new Error('This model file is cut off.'); v = buf.subarray(p, p + len); p += len; }
    else throw new Error('This is not a model file.');
    fields.push({ n, wire, v, raw: buf.subarray(start, p) });
  }
  return fields;
}

function varintBytes(value) {
  let v = BigInt(value);
  const out = [];
  do { out.push(Number(v & 127n) | (v > 127n ? 128 : 0)); v >>= 7n; } while (v > 0n);
  return Buffer.from(out);
}
const intField = (n, v) => Buffer.concat([varintBytes(n << 3), varintBytes(v)]);
const bytesField = (n, b) => Buffer.concat([varintBytes((n << 3) | 2), varintBytes(b.length), b]);
const text = (fields, n) => { const f = fields.find((x) => x.n === n); return f ? Buffer.from(f.v).toString('utf8') : ''; };

function dimsOf(tensor) {
  const dims = [];
  for (const f of tensor.filter((x) => x.n === FIELD.dims)) {
    if (f.wire === 0) dims.push(f.v);
    else for (let p = 0; p < f.v.length;) { let r = 0n, s = 0n, x; do { x = f.v[p++]; r |= BigInt(x & 127) << s; s += 7n; } while (x & 128); dims.push(r); }
  }
  return dims;
}

// The bytes of an .onnx graph → the same graph for ONNX Runtime 1.21 (the same Buffer when there is nothing to change).
export function fitGraph(bytes) {
  const model = parse(bytes);
  const graphField = model.find((f) => f.n === FIELD.graph);
  if (!graphField) throw new Error('This is not a model file.');
  const graph = parse(graphField.v);
  const tables = new Set();
  const isBits = (f) => f.n === FIELD.attribute && text(parse(f.v), FIELD.attrName) === 'bits';
  const nodes = new Map();
  for (const f of graph) {
    if (f.n !== FIELD.node) continue;
    const node = parse(f.v);
    if (text(node, FIELD.opType) !== 'GatherBlockQuantized') continue;
    const bits = node.find(isBits);
    if (!bits) continue; // already the older form
    if (parse(bits.v).find((x) => x.n === FIELD.attrInt)?.v !== 4n) throw new Error('This model is packed in a way this version cannot read.');
    const inputs = node.filter((x) => x.n === FIELD.nodeInput).map((x) => Buffer.from(x.v).toString('utf8'));
    for (const i of [inputs[0], inputs[3]]) if (i) tables.add(i); // the numbers and their zero points
    nodes.set(f, Buffer.concat(node.filter((x) => !isBits(x)).map((x) => x.raw)));
  }
  if (!nodes.size) return bytes;
  const out = graph.map((f) => {
    if (nodes.has(f)) return bytesField(f.n, nodes.get(f));
    if (f.n !== FIELD.initializer) return f.raw;
    const tensor = parse(f.v);
    if (!tables.has(text(tensor, FIELD.tensorName))) return f.raw;
    const type = Number(tensor.find((x) => x.n === FIELD.dataType)?.v);
    if (type === UINT4 || type === INT4) return f.raw;
    if (type !== UINT8 && type !== INT8) throw new Error('This model is packed in a way this version cannot read.');
    const dims = dimsOf(tensor);
    dims[dims.length - 1] *= 2n;
    return bytesField(f.n, Buffer.concat([
      ...dims.map((d) => intField(FIELD.dims, d)), intField(FIELD.dataType, type === UINT8 ? UINT4 : INT4),
      ...tensor.filter((x) => x.n !== FIELD.dims && x.n !== FIELD.dataType).map((x) => x.raw),
    ]));
  });
  return Buffer.concat(model.map((f) => (f === graphField ? bytesField(f.n, Buffer.concat(out)) : f.raw)));
}
