import test from 'node:test'
import assert from 'node:assert/strict'
import {
  compareInclinometerSurveys, differencesCsv, issuesCsv, parseInclinometerCsv,
  sampleSurveys, suggestCsvColumns, validCsvMapping
} from '../src/utils/inclinometerCsv.js'

function survey(text, file = 'survey.csv') {
  const table = parseInclinometerCsv(text)
  return { file, table, mapping: suggestCsvColumns(table.headers, table.delimiter) }
}

test('CSV handles quoted separators, quotes and physical line numbers', () => {
  const table = parseInclinometerCsv('\uFEFFdepth_m,a_mm,"Notes, field"\r\n1,0,"A ""quoted"" value\r\non two lines"\r\n2,1,test\r\n')
  assert.deepEqual(table.headers, ['depth_m', 'a_mm', 'Notes, field'])
  assert.deepEqual(table.rows.map(row => row.line), [2, 4])
  assert.equal(table.rows[0].fields[2], 'A "quoted" value\non two lines')
  assert.throws(() => parseInclinometerCsv('depth,a\n1,"1\n'), /Unclosed quoted field starting on line 2/)
})

test('sample surveys preserve zero readings and report a missing axis and depth', () => {
  const comparison = compareInclinometerSurveys(survey(sampleSurveys.baseline), survey(sampleSurveys.current))
  assert.equal(comparison.baseline, 9)
  assert.equal(comparison.current, 8)
  assert.equal(comparison.matched, 8)
  assert.equal(comparison.rows.at(-1).current.b, 0)
  assert.deepEqual(comparison.issues.map(({ code, depth, line, relatedLine }) => [code, depth, line, relatedLine]), [
    ['missing_reading', 10, 6, undefined],
    ['unmatched_depth', 12.5, null, 7]
  ])
  assert.match(differencesCsv(comparison.rows), /10,6,6,0\.8,4\.5,3\.7,0\.2,,/)
  assert.doesNotMatch(differencesCsv(comparison.rows), /^12\.5,/m)
})

test('normalized feet and inches match metric depths without filling invalid readings', () => {
  const baseline = survey('depth_m,a_mm,b_mm\n3.048,0,2\n6.096,4,3\n')
  const current = survey('depth_ft;a_in;b_in\n10;0,5;0\n20;foo;0\n', '@survey.csv')
  const comparison = compareInclinometerSurveys(baseline, current)
  assert.equal(comparison.matched, 2)
  assert.equal(comparison.rows[0].current.a, 12.7)
  assert.equal(comparison.rows[1].current.a, null)
  assert.match(differencesCsv(comparison.rows), /6\.096,3,3,4,,,3,0,-3/)
  assert.match(issuesCsv(comparison.issues), /"'@survey\.csv"/)
})

test('duplicate depths are excluded from the affected profile and reported with both source lines', () => {
  const baseline = survey('depth,a\n0,1\n5,3\n5,4\n')
  const current = survey('depth\ta\n0\t2\n5\t1\n')
  const comparison = compareInclinometerSurveys(baseline, current)
  assert.equal(comparison.rows[1].baseline, undefined)
  assert.equal(comparison.matched, 1)
  assert.deepEqual(comparison.issues.map(({ code, line }) => [code, line]), [['duplicate_depth', 3], ['duplicate_depth', 4]])
  assert.equal(validCsvMapping({ ...baseline.mapping, a: baseline.mapping.depth }, 2), false)
})
