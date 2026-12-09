<script setup>
import { computed, markRaw, nextTick, reactive, ref } from 'vue'
import InclinometerProfileChart from './InclinometerProfileChart.vue'
import soilcreateLogo from '../assets/soilcreate-logo.png'
import {
  compareInclinometerSurveys, differencesCsv, displacementChange, issuesCsv, maxCsvBytes,
  parseInclinometerCsv, sampleSurveys, suggestCsvColumns, validCsvMapping
} from '../utils/inclinometerCsv.js'

const surveyOptions = [
  { id: 'baseline', label: 'Baseline survey' },
  { id: 'current', label: 'Current survey' }
]
const columnOptions = [
  { id: 'depth', label: 'Depth column', blank: 'Choose depth' },
  { id: 'a', label: 'Axis A displacement', blank: 'Unused' },
  { id: 'b', label: 'Axis B displacement', blank: 'Unused' }
]
const issueNames = {
  invalid_depth: 'Missing or invalid depth',
  column_count: 'Column count differs from header (readings excluded)',
  missing_reading: 'Missing displacement reading',
  invalid_reading: 'Invalid displacement reading',
  duplicate_depth: 'Duplicate depth (excluded)',
  unmatched_depth: 'Depth absent from this survey'
}
const surveys = reactive(Object.fromEntries(surveyOptions.map(({ id }) => [
  id, { file: '', table: null, mapping: {}, error: '', busy: false, request: 0 }
])))
const previewLimit = 100
const resultHeading = ref(null)
const ready = survey => survey.table && !survey.busy && !survey.error && validCsvMapping(survey.mapping, survey.table.headers.length)
const results = computed(() => ready(surveys.baseline) && ready(surveys.current)
  ? compareInclinometerSurveys(surveys.baseline, surveys.current)
  : null
)
const chartAxes = computed(() => ['a', 'b'].filter(axis =>
  surveyOptions.some(({ id }) => surveys[id].mapping[axis] !== '')
))
const formatReading = value => value == null ? '—' : String(Number(value.toPrecision(9)))

function loadSurvey(survey, text, file) {
  const table = parseInclinometerCsv(text)
  survey.table = markRaw(table)
  survey.file = file
  survey.mapping = suggestCsvColumns(table.headers, table.delimiter)
  survey.error = ''
}

async function loadFile(id, file) {
  if (!file) return
  const survey = surveys[id]
  const request = ++survey.request
  survey.error = ''
  survey.busy = true
  try {
    if (file.size > maxCsvBytes) throw new Error('Choose a file under 5 MiB.')
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (request !== survey.request) return
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
    let text
    try {
      text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
    } catch {
      throw new Error('Save the file as UTF-8 CSV and try again.')
    }
    loadSurvey(survey, text, file.name)
  } catch (error) {
    if (request !== survey.request) return
    survey.file = ''
    survey.table = null
    survey.error = error.message || 'Unable to read this file.'
  } finally {
    if (request === survey.request) survey.busy = false
  }
}

function chooseFile(id, event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  return loadFile(id, file)
}

const hasLoaded = computed(() => surveyOptions.some(({ id }) => Boolean(surveys[id].file || surveys[id].table || surveys[id].error)))

function resetSurveys() {
  for (const { id } of surveyOptions) {
    const survey = surveys[id]
    survey.request++
    survey.file = ''
    survey.table = null
    survey.mapping = {}
    survey.error = ''
    survey.busy = false
  }
}

async function loadDemo() {
  for (const { id } of surveyOptions) {
    const survey = surveys[id]
    survey.request++
    survey.busy = false
    loadSurvey(survey, sampleSurveys[id], `demo-${id}.csv`)
  }
  await nextTick()
  resultHeading.value?.focus({ preventScroll: true })
  resultHeading.value?.scrollIntoView({ block: 'start' })
}

function downloadCsv(filename, content) {
  const blob = new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <div class="csv-tool">
    <div class="csv-topbar">
      <div class="csv-shell csv-topbar-inner">
        <a class="csv-brand" href="https://soilcreate.com/" target="_blank" rel="noopener noreferrer" aria-label="SoilCreate official website">
          <img :src="soilcreateLogo" alt="SoilCreate — Geotechnical Monitoring &amp; Testing Solutions" class="csv-brand-logo" />
        </a>
        <nav class="csv-topbar-nav" aria-label="SoilCreate links">
          <a href="https://soilcreate.com/" target="_blank" rel="noopener noreferrer">soilcreate.com ↗</a>
          <a href="https://soilcreate.com/products/inclinometer-selector" target="_blank" rel="noopener noreferrer">Inclinometer Selector ↗</a>
        </nav>
      </div>
    </div>

    <header class="csv-hero">
      <div class="csv-shell">
        <h1>Inclinometer CSV Plotter</h1>
        <p>Compare two surveys from the same borehole. Plot depth against displacement and check for missing or duplicate readings.</p>
        <span class="csv-private">Project files stay in your browser.</span>
      </div>
    </header>

    <main class="csv-shell csv-body">
      <section aria-labelledby="csv-input-heading">
        <div class="csv-section-bar">
          <div>
            <h2 id="csv-input-heading">Import surveys</h2>
            <p>Use pre-calculated displacement values with the same reference and axis directions.</p>
          </div>
          <div class="csv-bar-actions">
            <button v-if="hasLoaded" type="button" class="csv-button" @click="resetSurveys">Reset</button>
            <button type="button" class="csv-button csv-button-primary" @click="loadDemo">Load example surveys</button>
          </div>
        </div>

        <div class="csv-inputs">
          <fieldset v-for="{ id, label } in surveyOptions" :key="id" class="csv-input-panel">
            <legend>{{ label }}</legend>
            <label class="csv-drop" :for="'csv-file-' + id" @dragover.prevent @drop.prevent="loadFile(id, $event.dataTransfer.files[0])">
              <input :id="'csv-file-' + id" type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                :aria-label="'Choose ' + label.toLowerCase() + ' CSV'"
                @change="chooseFile(id, $event)">
              <strong>{{ surveys[id].file || 'Choose CSV or drop it here' }}</strong>
              <span>{{ surveys[id].busy ? 'Reading file…' : surveys[id].table ? surveys[id].table.rows.length + ' data rows · click to replace' : 'CSV or TSV · up to 5 MiB' }}</span>
            </label>
            <p v-if="surveys[id].error" class="csv-error" role="alert">{{ surveys[id].error }}</p>
            <div v-if="surveys[id].table" class="csv-mapping">
              <label v-for="column in columnOptions" :key="column.id">
                {{ column.label }}
                <select v-model="surveys[id].mapping[column.id]">
                  <option value="">{{ column.blank }}</option>
                  <option v-for="(header, i) in surveys[id].table.headers" :key="i" :value="String(i)">
                    {{ i + 1 }}. {{ header }}
                  </option>
                </select>
              </label>
              <label>
                Depth unit
                <select v-model="surveys[id].mapping.depthUnit">
                  <option value="m">Metres (m)</option>
                  <option value="ft">Feet (ft)</option>
                </select>
              </label>
              <label>
                Displacement unit (both axes)
                <select v-model="surveys[id].mapping.displacementUnit">
                  <option value="mm">Millimetres (mm)</option>
                  <option value="in">Inches (in)</option>
                </select>
              </label>
              <label>
                Decimal separator
                <select v-model="surveys[id].mapping.decimal">
                  <option value="dot">Period (1.25)</option>
                  <option value="comma">Comma (1,25)</option>
                </select>
              </label>
            </div>
            <p v-if="surveys[id].table && !ready(surveys[id]) && !surveys[id].busy" class="csv-error" role="status">
              Choose a depth column and at least one axis. Assign each column once.
            </p>
            <button type="button" class="csv-text-action" @click="downloadCsv('demo-' + id + '.csv', sampleSurveys[id])">
              Download example CSV ↓
            </button>
          </fieldset>
        </div>
      </section>

      <section v-if="results" class="csv-results" aria-labelledby="csv-results-heading">
        <div class="csv-section-bar">
          <div>
            <h2 id="csv-results-heading" ref="resultHeading" tabindex="-1">Survey comparison</h2>
            <p>Depth is shown in metres, displacement in millimetres. A break in a trace marks a missing or excluded reading.</p>
          </div>
          <button type="button" class="csv-button" :disabled="results.matched === 0"
            @click="downloadCsv('inclinometer-displacement-comparison.csv', differencesCsv(results.rows))">
            Download comparison CSV ↓
          </button>
        </div>
        <dl class="csv-stat-bar" aria-live="polite">
          <div><dt>Baseline depths</dt><dd>{{ results.baseline }}</dd></div>
          <div><dt>Current depths</dt><dd>{{ results.current }}</dd></div>
          <div><dt>Matched depths</dt><dd>{{ results.matched }}</dd></div>
          <div><dt>Checks to review</dt><dd>{{ results.issues.length }}</dd></div>
        </dl>
        <p v-if="results.matched === 0" class="csv-error" role="status">No depths match after unit conversion. Review the depth columns and units.</p>
        <div class="csv-charts" :class="{ 'csv-charts-single': chartAxes.length === 1 }">
          <InclinometerProfileChart v-for="axis in chartAxes" :key="axis" :axis="axis" :rows="results.rows" />
        </div>
        <p class="csv-reading-note">The comparison CSV shows current minus baseline where the depth and axis readings match. Depths are matched after unit conversion, with no interpolation.</p>
        <details v-if="results.matched" class="csv-matched">
          <summary>View matched readings</summary>
          <p v-if="results.matched > previewLimit" class="csv-reading-note">Showing the first {{ previewLimit }} depths. The CSV includes all {{ results.matched }}.</p>
          <div class="csv-table-scroll" tabindex="0" aria-label="Matched readings and displacement changes">
            <table>
              <thead>
                <tr>
                  <th scope="col">Depth (m)</th>
                  <template v-for="axis in chartAxes" :key="axis">
                    <th scope="col">{{ axis.toUpperCase() }} baseline (mm)</th>
                    <th scope="col">{{ axis.toUpperCase() }} current (mm)</th>
                    <th scope="col">{{ axis.toUpperCase() }} change (mm)</th>
                  </template>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in results.matchedRows.slice(0, previewLimit)" :key="row.depth">
                  <td>{{ row.depth }}</td>
                  <template v-for="axis in chartAxes" :key="axis">
                    <td>{{ formatReading(row.baseline[axis]) }}</td>
                    <td>{{ formatReading(row.current[axis]) }}</td>
                    <td>{{ formatReading(displacementChange(row.baseline[axis], row.current[axis])) }}</td>
                  </template>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <section v-else class="csv-empty" aria-labelledby="csv-empty-heading">
        <h2 id="csv-empty-heading">Survey comparison</h2>
        <p>Import and map both files, or load the example surveys, to see the profiles and checks.</p>
      </section>

      <section v-if="results" class="csv-audit" aria-labelledby="csv-audit-heading">
        <div class="csv-section-bar">
          <div>
            <h2 id="csv-audit-heading">Data checks</h2>
            <p v-if="results.issues.length > previewLimit">Showing the first {{ previewLimit }} checks. The CSV includes all {{ results.issues.length }}.</p>
            <p v-else-if="!results.issues.length">No issues found in the selected columns.</p>
          </div>
          <button type="button" class="csv-button" @click="downloadCsv('inclinometer-data-checks.csv', issuesCsv(results.issues))">
            Download checks CSV ↓
          </button>
        </div>
        <div v-if="results.issues.length" class="csv-table-scroll" tabindex="0" aria-label="Reported survey data issues">
          <table>
            <thead><tr><th scope="col">Survey</th><th scope="col">CSV line</th><th scope="col">Depth (m)</th><th scope="col">Axis</th><th scope="col">Check</th></tr></thead>
            <tbody>
              <tr v-for="(issue, index) in results.issues.slice(0, previewLimit)" :key="index">
                <td>{{ issue.survey }}</td>
                <td>{{ issue.line ?? '—' }}</td>
                <td>{{ issue.depth ?? '—' }}</td>
                <td>{{ issue.axis || '—' }}</td>
                <td>
                  {{ issueNames[issue.code] }}
                  <small v-if="issue.relatedLine"> · Other survey line {{ issue.relatedLine }}</small>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="csv-faq" aria-labelledby="csv-faq-heading">
        <h2 id="csv-faq-heading">Notes &amp; FAQ</h2>
        <div class="csv-faq-grid">
          <details>
            <summary>What CSV format is supported?</summary>
            <p>Any UTF-8 or UTF-16 CSV/TSV file with a header row containing depth and pre-calculated Axis A and/or Axis B displacement columns (for example <code>depth_m,a_mm,b_mm</code>). Both period (<code>1.25</code>) and comma (<code>1,25</code>) decimal separators are supported.</p>
          </details>
          <details>
            <summary>How are depths matched between baseline and current surveys?</summary>
            <p>Each survey is converted to metres and millimetres first, then matched at exact depth values with zero interpolation. Duplicate depths are flagged and excluded, and missing readings appear as clear breaks in the trace.</p>
          </details>
          <details>
            <summary>Are my borehole files uploaded to a server?</summary>
            <p>No. All parsing, unit conversion, plotting, and CSV/PNG exports run 100% locally in your browser. Your project monitoring data never leaves your device.</p>
          </details>
          <details>
            <summary>Can I mix metres/feet or mm/inches across surveys?</summary>
            <p>Yes. Each survey has independent depth unit (m / ft) and displacement unit (mm / in) selectors, and both profiles are normalized to metres and millimetres before comparison.</p>
          </details>
        </div>
      </section>
    </main>

    <footer class="csv-footer">
      <div class="csv-shell csv-footer-inner">
        <div class="csv-footer-brand">
          <a href="https://soilcreate.com/" target="_blank" rel="noopener noreferrer" aria-label="SoilCreate">
            <img :src="soilcreateLogo" alt="SoilCreate" class="csv-footer-logo" />
          </a>
          <span>Open-source browser utility · Runs 100% locally · <a href="https://soilcreate.com/" target="_blank" rel="noopener noreferrer">soilcreate.com</a></span>
        </div>
        <nav class="csv-footer-links" aria-label="Related resources">
          <a href="https://github.com/ohlala-xixi/inclinometer-csv-plotter" target="_blank" rel="noopener noreferrer">Source on GitHub ↗</a>
          <a href="https://soilcreate.com/products/inclinometer-selector" target="_blank" rel="noopener noreferrer">Inclinometer Selector ↗</a>
          <a href="https://soilcreate.com/products" target="_blank" rel="noopener noreferrer">Geotechnical Sensors ↗</a>
        </nav>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.csv-tool {
  --csv-ink: #24343e;
  --csv-muted: #526571;
  --csv-line: #dce4e8;
  --csv-accent: #9a3d24;
  color: var(--csv-ink);
  background: #fff;
}
.csv-shell { width: min(calc(100% - clamp(1.75rem, 7vw, 6rem)), 1120px); margin-inline: auto; }
.csv-topbar { background: #fff; border-bottom: 1px solid var(--csv-line); padding: .6rem 0; }
.csv-topbar-inner { display: flex; align-items: center; justify-content: space-between; gap: .75rem 1.25rem; flex-wrap: wrap; }
.csv-brand { display: inline-flex; align-items: center; text-decoration: none; }
.csv-brand-logo { display: block; height: 38px; width: auto; }
.csv-topbar-nav { display: flex; align-items: center; gap: 1.1rem; flex-wrap: wrap; font-size: .88rem; }
.csv-topbar-nav a { color: var(--csv-ink); font-weight: 650; text-decoration: none; }
.csv-topbar-nav a:hover { color: var(--csv-accent); text-decoration: underline; }
.csv-hero { padding: clamp(1.7rem, 4vw, 3.55rem) 0; background: #20333d; color: #fff; border-bottom: 4px solid #d96b3a; }
.csv-hero h1 { margin: 0; color: #fff; font-size: clamp(2rem, 5.1vw, 3.65rem); line-height: 1.06; letter-spacing: -.035em; font-weight: 850; }
.csv-hero p { max-width: 57ch; margin: .8rem 0 0; color: #e3ebef; line-height: 1.55; }
.csv-private { display: block; margin-top: .7rem; color: #c1d5df; font-size: .88rem; }
.csv-body { padding-block: clamp(1.55rem, 5vw, 3rem) 3.75rem; }
.csv-section-bar { display: flex; justify-content: space-between; align-items: flex-start; gap: .7rem 1.3rem; flex-wrap: wrap; margin-bottom: 1rem; }
.csv-tool h2 { margin: 0; color: var(--csv-ink); font-size: clamp(1.3rem, 3vw, 1.7rem); line-height: 1.2; font-weight: 780; }
.csv-section-bar p, .csv-empty p, .csv-reading-note { margin: .38rem 0 0; color: var(--csv-muted); font-size: .9rem; }
.csv-button {
  min-height: 44px;
  padding: .55rem .85rem;
  border: 1px solid var(--csv-line);
  border-radius: 6px;
  background: #fff;
  color: var(--csv-accent);
  font-size: .9rem;
  font-weight: 710;
}
.csv-button:hover:enabled { background: #fbf1eb; }
.csv-button:disabled { color: #64717b; opacity: .68; cursor: default; }
.csv-button-primary { background: var(--csv-accent); border-color: var(--csv-accent); color: #fff; }
.csv-button-primary:hover:enabled { background: #7e301c; }
.csv-inputs, .csv-charts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .85rem; }
.csv-charts-single { grid-template-columns: minmax(0, 1fr); max-width: 640px; }
.csv-input-panel { min-width: 0; margin: 0; padding: .8rem clamp(.8rem, 2vw, 1.3rem) 1rem; border: 1px solid var(--csv-line); border-radius: 8px; }
.csv-input-panel legend { padding-inline: .35rem; color: var(--csv-ink); font-weight: 760; }
.csv-drop {
  position: relative;
  display: grid;
  gap: .22rem;
  min-height: 84px;
  align-content: center;
  padding: .8rem;
  border: 1px dashed #8196a2;
  border-radius: 6px;
  background: #f3f7f9;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.csv-drop:hover { border-color: var(--csv-accent); }
.csv-drop input { position: absolute; width: 1px; height: 1px; margin: 0; opacity: 0; }
.csv-drop span { color: var(--csv-muted); font-size: .82rem; }
.csv-mapping { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .7rem .75rem; margin-top: .9rem; }
.csv-mapping label { display: grid; gap: .23rem; align-content: end; font-size: .8rem; font-weight: 650; }
.csv-mapping select { appearance: auto; width: 100%; min-width: 0; min-height: 42px; padding: .45rem; border: 1px solid #bccbd3; border-radius: 5px; background: #fff; color: var(--csv-ink); }
.csv-error { color: #96331e; margin: .55rem 0; font-size: .9rem; font-weight: 650; }
.csv-text-action { display: inline-block; margin-top: .6rem; padding-block: .36rem; min-height: 38px; color: var(--csv-accent); font-size: .85rem; font-weight: 700; }
.csv-text-action:hover, .csv-related:hover { text-decoration: underline; }
.csv-tool :is(a, button, select, [tabindex]):focus-visible, .csv-drop:focus-within { outline: 2px solid var(--csv-accent); outline-offset: 3px; }
.csv-results, .csv-empty, .csv-audit { margin-top: clamp(1.6rem, 4vw, 2.65rem); }
#csv-results-heading { scroll-margin-top: 1rem; }
.csv-empty { padding: 1.1rem; background: #f3f7f9; border-left: 3px solid #9bb1bc; border-radius: 5px; }
.csv-stat-bar { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .8rem; margin: 0 0 1rem; }
.csv-stat-bar div { padding: .65rem .8rem; background: #f2f6f8; border-top: 2px solid #c0cfd6; }
.csv-stat-bar dt { font-size: .8rem; color: var(--csv-muted); }
.csv-stat-bar dd { margin: .14rem 0 0; font-weight: 800; font-size: 1.35rem; font-variant-numeric: tabular-nums; }
.csv-reading-note { margin-top: .65rem; }
.csv-matched { margin-top: .9rem; }
.csv-matched summary { width: fit-content; padding: .55rem 0; color: var(--csv-accent); font-weight: 700; cursor: pointer; }
.csv-matched .csv-table-scroll { margin-top: .35rem; }
.csv-table-scroll { overflow-x: auto; border: 1px solid var(--csv-line); border-radius: 7px; }
.csv-table-scroll table { min-width: 510px; width: 100%; border-collapse: collapse; }
.csv-table-scroll th, .csv-table-scroll td { padding: .62rem .7rem; font-size: .86rem; text-align: start; }
.csv-table-scroll th { background: #f2f6f8; }
.csv-table-scroll td { border-top: 1px solid var(--csv-line); }
.csv-table-scroll small { color: var(--csv-muted); }
.csv-related { display: inline-block; margin-top: 1.45rem; color: var(--csv-accent); font-weight: 720; }
.csv-bar-actions { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; }
.csv-faq { margin-top: clamp(2rem, 5vw, 3rem); padding-top: 1.5rem; border-top: 1px solid var(--csv-line); }
.csv-faq-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .8rem; margin-top: 1rem; }
.csv-faq details { padding: .85rem 1rem; border: 1px solid var(--csv-line); border-radius: 7px; background: #fafcfd; }
.csv-faq summary { font-weight: 700; color: var(--csv-ink); cursor: pointer; font-size: .92rem; }
.csv-faq details p { margin: .55rem 0 0; color: var(--csv-muted); font-size: .88rem; line-height: 1.55; }
.csv-faq code { padding: .08rem .32rem; border-radius: 4px; background: #edf3f6; font-size: .84em; }
.csv-footer { border-top: 1px solid var(--csv-line); background: #fff; padding: 1.25rem 0; color: var(--csv-muted); font-size: .88rem; }
.csv-footer-inner { display: flex; justify-content: space-between; align-items: center; gap: .9rem 1.5rem; flex-wrap: wrap; }
.csv-footer-brand { display: flex; align-items: center; gap: .85rem; flex-wrap: wrap; }
.csv-footer-logo { display: block; height: 28px; width: auto; }
.csv-footer a { color: var(--csv-accent); font-weight: 680; text-decoration: none; }
.csv-footer a:hover { text-decoration: underline; }
.csv-footer-links { display: flex; gap: 1.15rem; flex-wrap: wrap; }
@media (max-width: 720px) {
  .csv-inputs, .csv-charts, .csv-faq-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 500px) {
  .csv-stat-bar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
