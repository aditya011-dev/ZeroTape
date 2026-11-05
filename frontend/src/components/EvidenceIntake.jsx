import { useRef, useState } from 'react'
import { Eye, FolderOpen, Upload, X } from 'lucide-react'
import { api, getRole } from '../api'
import { ActionButton, Panel } from './ui'
import EvidenceReport from './EvidenceReport'

// Evidence Engine intake — TEACHER-RUN ONLY. Students never upload:
// a teacher or mentor submits the class set here, the engine reports
// similarity evidence per method (never one blended figure, never a
// verdict), and a human records the disposition in the review queue.
// Supported files: .py · .ipynb · .txt · .md. Code is never executed.

const KIND_BY_EXT = { py: 'code', ipynb: 'notebook', txt: 'text', md: 'text' }

function kindOf(name) {
  const parts = name.split('.')
  const ext = parts.length > 1 ? parts.pop().toLowerCase() : ''
  return KIND_BY_EXT[ext] || null
}

function aliasOf(name) {
  return name.replace(/\.[^.]+$/, '')
}

export default function EvidenceIntake({ onCreated, kicker }) {
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)
  const [result, setResult] = useState(null)
  const [report, setReport] = useState(null)
  const [reportError, setReportError] = useState(null)
  const [dragActive, setDragActive] = useState(false)
  const folderRef = useRef(null)

  // One door for every way of choosing: the file picker, a drag-and-drop,
  // or a whole folder. `displayName` lets folder picks show (and be named
  // by) the file's own name instead of its folder path. Every pick ADDS to
  // the list — it never replaces it (a teacher builds the class set over
  // several picks). The same file picked twice (same name + size) is kept
  // only once.
  function pick(list, displayName) {
    setFail(null)
    const incoming = Array.from(list || []).map((f) => {
      const name = displayName ? displayName(f) : f.name
      return {
        file: f,
        name,
        size: f.size,
        kind: kindOf(name),
        alias: aliasOf(name),
        isStarter: /^starter|template|boilerplate/i.test(name),
      }
    })
    setFiles((prev) => {
      const seen = new Set(prev.map((x) => `${x.name}::${x.size}`))
      const fresh = incoming.filter((x) => {
        const key = `${x.name}::${x.size}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      return [...prev, ...fresh]
    })
  }

  function removeFile(i) {
    setFiles((fs) => fs.filter((_, j) => j !== i))
  }

  function pickFolder(list) {
    pick(list, (f) => (f.webkitRelativePath || f.name).split('/').pop() || f.name)
  }

  function onDrop(e) {
    e.preventDefault()
    setDragActive(false)
    if (e.dataTransfer?.files?.length) pick(e.dataTransfer.files)
  }

  async function submit(e) {
    e.preventDefault()
    const usable = files.filter((f) => f.kind && f.alias.trim())
    if (usable.length === 0) return
    setBusy(true)
    setFail(null)
    setResult(null)
    setReport(null)
    try {
      const submissions = await Promise.all(
        usable.map(async (f) => ({
          student_alias: f.alias.trim(),
          kind: f.kind,
          content: await f.file.text(),
          is_starter: f.isStarter,
        })),
      )
      const out = await api.post('/evidence/jobs', { submissions, created_by: getRole() })
      setResult(out)
      setFiles([])
      onCreated?.()
    } catch (err) {
      setFail(err)
    } finally {
      setBusy(false)
    }
  }

  async function loadReport(jobId) {
    setReportError(null)
    setReport(null)
    try {
      setReport(await api.get(`/evidence/jobs/${jobId}/report`))
    } catch (err) {
      setReportError(err)
    }
  }

  const skipped = files.filter((f) => !f.kind)

  return (
    <Panel title="Submit work for comparison — Evidence Engine" kicker={kicker}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Teachers submit the class set; students never upload. ZeroTape reports{' '}
        <span className="text-slate-300">how similar the work looks, one check at a time — never a
        single “copying percentage” and never a verdict</span>. You review the evidence in the
        queue below and decide; the usual next step is a short viva (a brief talk). Supported
        files:{' '}
        <span className="font-mono">.py · .ipynb · .txt · .md</span>. Submitted code is never
        executed.
      </p>
      <form onSubmit={submit} className="space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragActive(true)
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={onDrop}
          className={`space-y-2 rounded-lg border border-dashed p-3 transition ${
            dragActive ? 'border-zt-cyan/70 bg-zt-cyan/5' : 'border-line'
          }`}
        >
          <input
            type="file"
            multiple
            accept=".py,.ipynb,.txt,.md"
            onChange={(e) => {
              pick(e.target.files)
              e.target.value = ''
            }}
            className="block w-full cursor-pointer rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-300 file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-line file:bg-panel2 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-100"
          />
          <p className="text-xs leading-relaxed text-slate-500">
            Choose files — you can add more after. Hold the Command key and click to pick several
            at once, come back and pick again to add more, or drag a whole set onto this box.
            Every pick adds to the list below.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => folderRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-zt-cyan/50 hover:text-zt-cyan"
            >
              <FolderOpen size={13} /> …or pick a whole folder
            </button>
            <span className="text-[11px] text-slate-500">
              Every readable file in the folder is added, named by its file name.
            </span>
          </div>
          <input
            ref={(el) => {
              folderRef.current = el
              if (el) el.setAttribute('webkitdirectory', '')
            }}
            type="file"
            accept=".py,.ipynb,.txt,.md"
            onChange={(e) => {
              pickFolder(e.target.files)
              e.target.value = ''
            }}
            className="hidden"
          />
        </div>
        {files.length > 0 && (
          <>
            <div className="flex items-center gap-3">
              <p className="text-xs font-medium text-slate-200">
                {files.length} file{files.length === 1 ? '' : 's'} ready to compare
              </p>
              <button
                type="button"
                onClick={() => setFiles([])}
                className="text-xs text-slate-500 underline-offset-2 transition hover:text-zt-rose hover:underline"
              >
                Clear all
              </button>
            </div>
            <ul className="space-y-1.5">
              {files.map((f, i) => (
                <li
                  key={`${f.name}-${f.size}`}
                  className="flex flex-wrap items-center gap-2 rounded-md bg-panel2 px-2.5 py-1.5 text-xs text-slate-300"
                >
                  <span className="font-mono">{f.name}</span>
                  {f.kind ? (
                    <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[10px] text-zt-cyan">{f.kind}</span>
                  ) : (
                    <span className="rounded bg-zt-rose/10 px-1.5 py-0.5 font-mono text-[10px] text-zt-rose">
                      unsupported — will be skipped
                    </span>
                  )}
                  {f.kind && (
                    <>
                      <label className="flex items-center gap-1.5 text-slate-400">
                        student
                        <input
                          value={f.alias}
                          onChange={(e) =>
                            setFiles((fs) => fs.map((x, j) => (j === i ? { ...x, alias: e.target.value } : x)))
                          }
                          className="w-32 rounded border border-line bg-ink px-1.5 py-0.5 font-mono text-[11px] text-slate-100 outline-none focus:border-zt-cyan/60"
                        />
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5 text-slate-400">
                        <input
                          type="checkbox"
                          checked={f.isStarter}
                          onChange={(e) =>
                            setFiles((fs) => fs.map((x, j) => (j === i ? { ...x, isStarter: e.target.checked } : x)))
                          }
                          className="accent-zt-teal"
                        />
                        starter / template code
                      </label>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    title={`Remove ${f.name}`}
                    onClick={() => removeFile(i)}
                    className="ml-auto inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-500 transition hover:bg-ink hover:text-zt-rose"
                  >
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {skipped.length > 0 && (
          <p className="text-xs text-slate-500">
            {skipped.length} file(s) use a type ZeroTape cannot read and will be skipped — the
            same rule the safe ZIP upload applies.
          </p>
        )}
        <ActionButton busy={busy} className="py-2" disabled={files.filter((f) => f.kind).length === 0}>
          <Upload size={13} /> Run the comparison
        </ActionButton>
      </form>

      {fail && <p className="mt-3 text-sm leading-relaxed text-red-400">{fail.message}</p>}

      {result && (
        <div className="mt-4 border-t border-line/60 pt-3">
          <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-slate-200">
            Comparison recorded as evidence job{' '}
            <span className="font-mono text-zt-cyan">{result.job_id}</span> · status{' '}
            <span className="font-mono">{result.status}</span> — it is now in the review queue below.
            <button
              onClick={() => loadReport(result.job_id)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-zt-cyan/50 hover:text-zt-cyan"
            >
              <Eye size={13} /> Fetch latest report
            </button>
          </p>
          <EvidenceReport report={result} />
          {reportError && <p className="mt-2 text-xs text-red-400">{reportError.message}</p>}
          {report && (
            <div className="mt-3">
              <EvidenceReport report={report} />
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}
