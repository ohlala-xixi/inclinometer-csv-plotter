export const maxCsvBytes = 5 * 1024 * 1024
const maxCsvRecords = 30_001
const axes = ['a', 'b']
const depthFactors = { m: 1, ft: 0.3048 }
const displacementFactors = { mm: 1, in: 25.4 }

function guessDelimiter(text) {
  const counts = { ',': 0, ';': 0, '\t': 0 }
  let quoted = false
  let content = false
  for (const char of text) {
    if (char === '"') quoted = !quoted
    if (quoted) continue
    if (char === '\n' && content) break
    if (Object.hasOwn(counts, char)) counts[char]++
    if (char.trim()) content = true
  }
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0]
}

export function parseInclinometerCsv(input) {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const delimiter = guessDelimiter(text)
  const records = []
  let fields = []
  let field = ''
  let line = 1
  let startLine = 1
  let quoted = false
  let closed = false

  function endField() {
    fields.push(field.trim())
    field = ''
    closed = false
  }
  function endRecord() {
    endField()
    if (fields.some(Boolean) || fields.length > 1) records.push({ line: startLine, fields })
    if (records.length > maxCsvRecords) throw new Error('Use a CSV with up to 30,000 data rows.')
    fields = []
    startLine = line + 1
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (char === '"') {
        quoted = false
        closed = true
      } else {
        field += char
      }
    } else if (char === delimiter) {
      endField()
    } else if (char === '\n') {
      endRecord()
    } else if (closed) {
      if (char !== ' ') throw new Error(`Unexpected character after a closing quote on line ${line}.`)
    } else if (char === '"') {
      if (field.trim()) throw new Error(`Unexpected quote on line ${line}.`)
      field = ''
      quoted = true
    } else {
      field += char
    }
    if (char === '\n') line++
  }
  if (quoted) throw new Error(`Unclosed quoted field starting on line ${startLine}.`)
  endRecord()

  const [header, ...rows] = records
  if (!header || header.fields.length < 2 || !rows.length) {
    throw new Error('Include a header and at least one data row, with separate depth and displacement columns.')
  }
  return {
    headers: header.fields.map((name, i) => name || `Column ${i + 1}`),
    rows,
    delimiter
  }
}

export function suggestCsvColumns(headers, delimiter) {
  const normalized = headers.map(header => header.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())
  const find = (pattern) => {
    const index = normalized.findIndex(name => pattern.test(name))
    return index < 0 ? '' : String(index)
  }
  const depth = find(/^(?:measured )?depth(?: (?:m|meter|meters|metre|metres|ft|feet))?$/)
  const a = find(/^(?:a(?: axis)?(?: (?:disp|displacement))?|(?:disp|displacement) a)(?: (?:mm|in|inch|inches))?$/)
  const b = find(/^(?:b(?: axis)?(?: (?:disp|displacement))?|(?:disp|displacement) b)(?: (?:mm|in|inch|inches))?$/)
  const selectedUnits = [a, b].filter(Boolean).map(index => normalized[index].split(' ').at(-1))
  const explicitUnits = new Set(selectedUnits.map(unit => /^in(ch(es)?)?$/.test(unit) ? 'in' : unit).filter(unit => unit === 'mm' || unit === 'in'))
  return {
    depth, a, b,
    depthUnit: / (?:ft|feet)$/.test(normalized[depth] || '') ? 'ft' : 'm',
    displacementUnit: explicitUnits.size === 1 ? [...explicitUnits][0] : 'mm',
    decimal: delimiter === ';' ? 'comma' : 'dot'
  }
}

export function validCsvMapping(mapping, headerCount) {
  const columns = [mapping.depth, mapping.a, mapping.b].filter(value => value !== '')
  return mapping.depth !== '' && (mapping.a !== '' || mapping.b !== '') &&
    new Set(columns).size === columns.length &&
    columns.every(value => /^\d+$/.test(value) && Number(value) < headerCount)
}

function parseNumber(cell, decimal) {
  const value = (cell || '').trim()
  const normalized = decimal === 'comma' ? value.replace(',', '.') : value
  if (decimal === 'comma' && value.includes('.')) return null
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized) && Number.isFinite(Number(normalized))
    ? Number(normalized)
    : null
}

function readProfile({ file, table, mapping }, survey) {
  const points = new Map()
  const duplicates = new Map()
  const issues = []
  const report = (line, depth, axis, code) => issues.push({ survey, file, line, depth, axis, code })

  for (const { line, fields } of table.rows) {
    const depthInput = parseNumber(fields[mapping.depth], mapping.decimal)
    const scaledDepth = depthInput === null ? NaN : Math.round(depthInput * depthFactors[mapping.depthUnit] * 1e9)
    if (!Number.isSafeInteger(scaledDepth) || depthInput < 0) {
      report(line, null, '', 'invalid_depth')
      continue
    }
    const depth = scaledDepth / 1e9
    const values = { a: null, b: null }
    if (fields.length !== table.headers.length) {
      report(line, depth, '', 'column_count')
    } else {
      for (const axis of axes.filter(axis => mapping[axis] !== '')) {
        const cell = fields[mapping[axis]]
        const reading = parseNumber(cell, mapping.decimal)
        const mm = reading === null ? NaN : reading * displacementFactors[mapping.displacementUnit]
        if (Number.isFinite(mm) && Math.abs(mm) <= Number.MAX_SAFE_INTEGER) values[axis] = mm
        else report(line, depth, axis.toUpperCase(), cell?.trim() ? 'invalid_reading' : 'missing_reading')
      }
    }

    if (duplicates.has(depth)) {
      duplicates.get(depth).push(line)
    } else if (points.has(depth)) {
      duplicates.set(depth, [points.get(depth).line, line])
      points.delete(depth)
    } else {
      points.set(depth, { line, ...values })
    }
  }
  for (const [depth, lines] of duplicates) {
    for (const line of lines) report(line, depth, '', 'duplicate_depth')
  }
  return { points, duplicates, issues }
}

export function compareInclinometerSurveys(baseline, current) {
  const before = readProfile(baseline, 'Baseline')
  const after = readProfile(current, 'Current')
  const issues = [...before.issues, ...after.issues]
  const depths = [...new Set([
    ...before.points.keys(), ...after.points.keys(), ...before.duplicates.keys(), ...after.duplicates.keys()
  ])].sort((a, b) => a - b)

  const rows = depths.map(depth => {
    const first = before.points.get(depth)
    const second = after.points.get(depth)
    if (first && !second && !after.duplicates.has(depth)) {
      issues.push({ survey: 'Current', file: current.file, line: null, depth, axis: '', code: 'unmatched_depth', relatedLine: first.line })
    }
    if (second && !first && !before.duplicates.has(depth)) {
      issues.push({ survey: 'Baseline', file: baseline.file, line: null, depth, axis: '', code: 'unmatched_depth', relatedLine: second.line })
    }
    return { depth, baseline: first, current: second, matched: Boolean(first && second) }
  })
  const matched = rows.filter(row => row.matched)
  return {
    rows,
    issues,
    matched: matched.length,
    matchedRows: matched,
    baseline: before.points.size,
    current: after.points.size
  }
}

const csvCell = value => {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  const text = /^[\s]*[=+\-@\t\r\n]|^[\t\r\n]/.test(value) ? "'" + value : value
  return `"${text.replaceAll('"', '""')}"`
}
const writeCsv = rows => rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
const roundReading = value => value == null ? null : Number(value.toPrecision(12))
export const displacementChange = (before, after) =>
  before == null || after == null ? null : roundReading(after - before)

export function issuesCsv(issues) {
  return writeCsv([
    ['survey', 'source_file', 'source_line', 'depth_m', 'axis', 'issue', 'other_survey_line'],
    ...issues.map(issue => [issue.survey, issue.file, issue.line, issue.depth, issue.axis, issue.code, issue.relatedLine])
  ])
}

export function differencesCsv(rows) {
  return writeCsv([
    ['depth_m', 'baseline_line', 'current_line', 'baseline_a_mm', 'current_a_mm', 'change_a_mm', 'baseline_b_mm', 'current_b_mm', 'change_b_mm'],
    ...rows.filter(row => row.matched).map(({ depth, baseline, current }) => [
      depth, baseline.line, current.line,
      ...axes.flatMap(axis => {
        const a = baseline[axis]
        const b = current[axis]
        return [roundReading(a), roundReading(b), displacementChange(a, b)]
      })
    ])
  ])
}

export const sampleSurveys = {
  baseline: [
    'depth_m,a_mm,b_mm', '0,2.2,-0.6', '2.5,1.7,-0.4', '5,1.4,-0.1', '7.5,1.1,0.2',
    '10,0.8,0.2', '12.5,0.5,0.1', '15,0.4,0.1', '17.5,0.2,0', '20,0,0'
  ].join('\n') + '\n',
  current: [
    'depth_m,a_mm,b_mm', '0,11.4,-3.9', '2.5,10.3,-3.2', '5,8.6,-2.6', '7.5,6.8,-2.1',
    '10,4.5,', '15,1.3,-0.3', '17.5,0.6,-0.1', '20,0,0'
  ].join('\n') + '\n'
}
