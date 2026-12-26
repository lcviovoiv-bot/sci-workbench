import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

export function sha256Hex(content) {
  return createHash('sha256').update(content).digest('hex')
}

function coerceCell(raw) {
  if (raw === null || raw === undefined) return ''
  if (typeof raw === 'number' || typeof raw === 'boolean') return raw
  const trimmed = String(raw).trim()
  if (trimmed === '') return ''
  const num = Number(trimmed)
  if (Number.isFinite(num) && /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    return num
  }
  return trimmed
}

/**
 * RFC-4180-compatible delimited text parser (supports quoted fields and escaped quotes).
 * @param {string} text - CSV or TSV content.
 * @param {string} delimiter - Field separator (',' or '\t').
 */
export function parseDelimited(text, delimiter = ',') {
  const clean = text.replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1
      row.push(field)
      field = ''
      if (row.some(cell => cell.trim() !== '')) {
        rows.push(row)
      }
      row = []
    } else {
      field += ch
    }
  }
  row.push(field)
  if (row.some(cell => cell.trim() !== '')) {
    rows.push(row)
  }

  if (rows.length === 0) return { columns: [], rows: [] }
  const columns = rows[0].map(h => h.trim())
  const records = rows.slice(1).map((values) => {
    const obj = {}
    for (let c = 0; c < columns.length; c += 1) {
      obj[columns[c]] = coerceCell(values[c] ?? '')
    }
    return obj
  })
  return { columns, rows: records }
}

function normalizeInlineRows(inlineData) {
  if (!Array.isArray(inlineData) || inlineData.length === 0) {
    throw new Error('sci-plot: inline "data" must be a non-empty array of row objects')
  }
  const colSet = new Set()
  const rows = inlineData.map((item, idx) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`sci-plot: data[${idx}] must be a plain object`)
    }
    const obj = {}
    for (const [key, val] of Object.entries(item)) {
      colSet.add(key)
      obj[key] = coerceCell(val)
    }
    return obj
  })
  return { columns: [...colSet], rows }
}

/**
 * Load tabular dataset from a file path (CSV/TSV/JSON) or inline array.
 * Returns normalized rows, column names, and SHA-256 of the raw input bytes.
 */
export async function loadDataset({ dataPath, inlineData, signal }) {
  if (dataPath) {
    const rawBuffer = await readFile(dataPath, { signal })
    const rawText = rawBuffer.toString('utf8')
    const inputSha256 = sha256Hex(rawBuffer)
    const ext = extname(dataPath).toLowerCase()
    let parsed
    if (ext === '.json') {
      const json = JSON.parse(rawText)
      const list = Array.isArray(json) ? json : (Array.isArray(json?.rows) ? json.rows : null)
      if (!list) {
        throw new Error(`sci-plot: JSON dataset at "${dataPath}" must be an array or { rows: [...] }`)
      }
      parsed = normalizeInlineRows(list)
    } else if (ext === '.tsv' || ext === '.tab') {
      parsed = parseDelimited(rawText, '\t')
    } else {
      parsed = parseDelimited(rawText, ',')
    }
    if (parsed.rows.length === 0) {
      throw new Error(`sci-plot: dataset "${dataPath}" contains no data rows`)
    }
    return {
      sourcePath: dataPath,
      inputSha256,
      columns: parsed.columns,
      rows: parsed.rows,
    }
  }

  if (inlineData !== undefined) {
    const serialized = JSON.stringify(inlineData)
    const parsed = normalizeInlineRows(inlineData)
    return {
      sourcePath: null,
      inputSha256: sha256Hex(serialized),
      columns: parsed.columns,
      rows: parsed.rows,
    }
  }

  throw new Error('sci-plot: either "data_path" or "data" must be provided')
}
