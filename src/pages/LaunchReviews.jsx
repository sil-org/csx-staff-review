import { useEffect, useState } from 'react'
import Page, { Todo } from '../components/Page'
import { useRev } from '../context/RevContext'
import { cyclePreview, openCycle, cycleHistory, listRequiredReviews, setRequiredReview, getSettings, updateSettings } from '../lib/rev'
import { fiscalYearOf, fiscalQuarterOf } from '../lib/fiscal'

const REVIEW_KEYS = [['q1', 'Q1'], ['q2', 'Q2'], ['q3', 'Q3'], ['q4', 'Q4'], ['annual', 'Annual']]

// Two fiscal years' worth of cycles to pick from when opening one.
function cycleOptions(fy) {
  const opts = []
  for (const y of [fy, fy - 1]) {
    for (let q = 1; q <= 4; q++) opts.push({ key: `quarterly:${y}:${q}`, label: `Q${q} FY${y}`, kind: 'quarterly', year: y, quarter: q })
    opts.push({ key: `annual:${y}`, label: `Annual FY${y}`, kind: 'annual', year: y, quarter: null })
  }
  return opts
}

function cycleLabel(c) {
  return c.period_quarter ? `Q${c.period_quarter} FY${c.period_year}` : `Annual FY${c.period_year}`
}

export default function LaunchReviews() {
  const rev = useRev()

  if (!rev.ready) return <Page title="Launch reviews"><p className="text-gray-500">Loading…</p></Page>

  const canLaunch = rev.admin || (rev.headed && rev.headed.length > 0)
  if (!canLaunch) {
    return <Page title="Launch reviews"><Todo>You need to head a department, or have admin access, to launch reviews.</Todo></Page>
  }

  return (
    <Page title="Launch reviews" subtitle="Send a review to everyone in a department you lead, including the departments below it.">
      <Todo>
        Pick a department and a review, edit the email (rich text), send. See design/Launch-Reviews.dc.html. RPCs:
        rev_launch_preview, rev_launch_cycle, rev_department_report, rev_department_status.
      </Todo>

      {rev.admin && <AdminCycleTools />}
    </Page>
  )
}

// Org-wide cycle management: opening a cycle for every participant at once (rather than one
// department's launch), required reviews, and settings. Admin-only -- a department head who
// isn't also an admin only sees the launch flow above.
function AdminCycleTools() {
  const [required, setRequired] = useState(null)
  const [reqError, setReqError] = useState('')
  const [settings, setSettings] = useState(null)
  const [settingsError, setSettingsError] = useState('')
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState('')

  function loadRequiredReviews() {
    setReqError('')
    listRequiredReviews().then(setRequired).catch(e => setReqError(e.message))
  }
  function loadSettings() {
    setSettingsError('')
    getSettings().then(setSettings).catch(e => setSettingsError(e.message))
  }
  function loadHistory() {
    setHistoryError('')
    cycleHistory().then(setHistory).catch(e => setHistoryError(e.message))
  }

  useEffect(() => {
    loadRequiredReviews()
    loadSettings()
    loadHistory()
  }, [])

  function toggleRequired(hours, review, value) {
    setRequired(rs => rs.map(r => (r.hours === hours && r.review === review ? { ...r, required: value } : r)))
    setRequiredReview(hours, review, value).catch(e => { setReqError(e.message); loadRequiredReviews() })
  }

  function toggleSkipQ4(checked) {
    setSettings(s => ({ ...s, skip_q4_review: checked }))
    updateSettings({ skip_q4_review: checked }).catch(e => { setSettingsError(e.message); loadSettings() })
  }

  function handleReminderDayChange(value) {
    setSettings(s => ({ ...s, reminder_day_of_month: value === '' ? '' : Number(value) }))
  }

  function handleReminderDayBlur(value) {
    const day = Number(value)
    if (!Number.isInteger(day) || day < 1 || day > 28) { loadSettings(); return }
    updateSettings({ reminder_day_of_month: day }).catch(e => { setSettingsError(e.message); loadSettings() })
  }

  const cycleOpts = cycleOptions(fiscalYearOf())
  const [cycleKey, setCycleKey] = useState(() => `quarterly:${fiscalYearOf()}:${fiscalQuarterOf()}`)
  const [preview, setPreview] = useState(null)
  const [previewError, setPreviewError] = useState('')
  const [opening, setOpening] = useState(false)
  const [openMessage, setOpenMessage] = useState('')

  useEffect(() => {
    const opt = cycleOpts.find(o => o.key === cycleKey)
    if (!opt) return
    setPreview(null)
    setPreviewError('')
    cyclePreview(opt.kind, opt.year, opt.quarter)
      .then(rows => setPreview(rows[0] || null))
      .catch(e => setPreviewError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycleKey])

  async function handleOpenCycle(opt) {
    setOpening(true)
    setOpenMessage('')
    setPreviewError('')
    try {
      const count = await openCycle(opt.kind, opt.year, opt.quarter)
      setOpenMessage(`Opened ${count} review${count === 1 ? '' : 's'}.`)
      loadHistory()
      const rows = await cyclePreview(opt.kind, opt.year, opt.quarter)
      setPreview(rows[0] || null)
    } catch (e) {
      setPreviewError(e.message)
    } finally {
      setOpening(false)
    }
  }

  return (
    <>
      <OpenCycleCard opts={cycleOpts} cycleKey={cycleKey}
        onChangeKey={key => { setCycleKey(key); setOpenMessage('') }}
        preview={preview} previewError={previewError} opening={opening} openMessage={openMessage}
        settings={settings} onOpen={handleOpenCycle} />

      <RequiredReviewsSection required={required} error={reqError} onToggle={toggleRequired} />

      <SettingsSection settings={settings} error={settingsError}
        onToggleSkipQ4={toggleSkipQ4} onReminderDayChange={handleReminderDayChange} onReminderDayBlur={handleReminderDayBlur} />

      <CycleHistorySection history={history} error={historyError} />
    </>
  )
}

function OpenCycleCard({ opts, cycleKey, onChangeKey, preview, previewError, opening, openMessage, settings, onOpen }) {
  const opt = opts.find(o => o.key === cycleKey) || opts[0]
  const blocked = opt.kind === 'quarterly' && opt.quarter === 4 && settings?.skip_q4_review

  let note = ''
  if (blocked) {
    note = 'Q4 reviews are turned off in settings below. Turn that off to open one.'
  } else if (preview) {
    const totalPeople = preview.eligible + preview.not_required + preview.already_open
    if (preview.eligible === 0 && preview.already_open > 0) {
      note = 'This cycle is already open for everyone who needs it.'
    } else {
      note = `${preview.eligible} of ${totalPeople} people need a ${opt.label} review.`
      if (preview.not_required > 0) {
        note += ` ${preview.not_required} ${preview.not_required === 1 ? 'person is' : 'people are'} not required to have one, based on their hours.`
      }
    }
  }

  const disabled = opening || blocked || !preview || preview.eligible === 0
  const buttonLabel = opening ? 'Opening…' : blocked ? 'Q4 is turned off' : (preview && preview.eligible === 0 ? 'Nothing to open' : `Open ${opt.label} reviews for ${preview?.eligible ?? 0}`)

  return (
    <section aria-labelledby="open" className="bg-white border border-gray-200 rounded-xl p-5 mt-6 flex flex-col gap-3">
      <h2 id="open" className="text-lg font-semibold m-0">Open a review cycle</h2>
      <p className="text-sm text-gray-600 m-0">
        Creates a review for every eligible participant org-wide, outside any one department&rsquo;s launch. Use this for a
        bulk open; a department head&rsquo;s own launch (above) only reaches their department and below.
      </p>
      <label className="flex flex-col gap-1 text-sm font-semibold max-w-[260px]">
        Cycle
        <select value={cycleKey} onChange={e => onChangeKey(e.target.value)}
          className="border border-gray-400 rounded-lg px-3 min-h-[44px] bg-white font-normal">
          {opts.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>
      {previewError && <p role="alert" className="text-red-700 text-sm">{previewError}</p>}
      {!previewError && <p className="text-sm text-gray-600 m-0">{preview ? note : 'Loading…'}</p>}
      <button type="button" disabled={disabled} onClick={() => onOpen(opt)}
        className={`self-start rounded-lg px-4 min-h-[44px] text-sm font-semibold text-white disabled:opacity-60 ${disabled ? 'bg-gray-500' : 'bg-brand'}`}>
        {buttonLabel}
      </button>
      {openMessage && <span role="status" className="text-sm text-green-800">{openMessage}</span>}
    </section>
  )
}

function RequiredReviewsSection({ required, error, onToggle }) {
  return (
    <section aria-labelledby="req" className="bg-white border border-gray-200 rounded-xl p-5 mt-6 flex flex-col gap-3">
      <h2 id="req" className="text-lg font-semibold m-0">Required reviews</h2>
      <p className="text-sm text-gray-600 m-0">
        Which reviews each person must have, based on their hours. Opening or launching a cycle creates reviews only for people it&rsquo;s required for.
      </p>
      {error && <p role="alert" className="text-red-700 text-sm">{error}</p>}
      {required === null && !error && <p className="text-gray-500">Loading…</p>}
      {required && (
        <table className="w-full border-collapse text-[15px]">
          <thead>
            <tr className="text-left">
              <th scope="col" className="py-1.5 px-1 text-xs text-gray-600 font-semibold">Review</th>
              <th scope="col" className="py-1.5 px-1 text-xs text-gray-600 font-semibold text-center">Full-time</th>
              <th scope="col" className="py-1.5 px-1 text-xs text-gray-600 font-semibold text-center">Part-time</th>
            </tr>
          </thead>
          <tbody>
            {REVIEW_KEYS.map(([key, label]) => {
              const ft = required.find(r => r.hours === 'full_time' && r.review === key)
              const pt = required.find(r => r.hours === 'part_time' && r.review === key)
              return (
                <tr key={key}>
                  <th scope="row" className="py-0.5 px-1 text-left font-semibold border-t border-gray-100">{label}</th>
                  <td className="py-0.5 px-1 text-center border-t border-gray-100">
                    <input type="checkbox" checked={!!ft?.required} onChange={e => onToggle('full_time', key, e.target.checked)}
                      aria-label={`${label} review required for full-time`} className="w-5 h-5" />
                  </td>
                  <td className="py-0.5 px-1 text-center border-t border-gray-100">
                    <input type="checkbox" checked={!!pt?.required} onChange={e => onToggle('part_time', key, e.target.checked)}
                      aria-label={`${label} review required for part-time`} className="w-5 h-5" />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <p className="text-xs text-gray-600 m-0">Q4 stays off for everyone while the Q4 setting below is on.</p>
    </section>
  )
}

function SettingsSection({ settings, error, onToggleSkipQ4, onReminderDayChange, onReminderDayBlur }) {
  return (
    <section aria-labelledby="set" className="bg-white border border-gray-200 rounded-xl p-5 mt-6 flex flex-col gap-3">
      <h2 id="set" className="text-lg font-semibold m-0">Settings</h2>
      {error && <p role="alert" className="text-red-700 text-sm">{error}</p>}
      {settings === null && !error && <p className="text-gray-500">Loading…</p>}
      {settings && (
        <>
          <label className="flex gap-2.5 items-start text-[15px]">
            <input type="checkbox" checked={settings.skip_q4_review} onChange={e => onToggleSkipQ4(e.target.checked)} className="w-5 h-5 mt-0.5" />
            <span>Skip the Q4 quarterly review. The annual review covers it.</span>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold max-w-[260px]">
            Monthly check-in reminder goes out on day
            <input type="number" min={1} max={28} value={settings.reminder_day_of_month}
              onChange={e => onReminderDayChange(e.target.value)} onBlur={e => onReminderDayBlur(e.target.value)}
              className="w-24 border border-gray-400 rounded-lg px-3 min-h-[44px] font-normal" />
          </label>
        </>
      )}
    </section>
  )
}

function CycleHistorySection({ history, error }) {
  return (
    <section aria-labelledby="cyc" className="bg-white border border-gray-200 rounded-xl p-5 mt-6">
      <h2 id="cyc" className="text-lg font-semibold m-0 mb-1">Review cycles</h2>
      <p className="text-sm text-gray-600 mb-3">Every cycle opened so far, newest first.</p>
      {error && <p role="alert" className="text-red-700 mb-3">{error}</p>}
      {history === null && !error && <p className="text-gray-500">Loading…</p>}
      {history && history.length === 0 && <Todo>No cycles opened yet.</Todo>}
      {history && history.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-[15px]">
            <thead>
              <tr className="text-left bg-gray-50">
                <th scope="col" className="px-3 py-2 text-xs text-gray-600 font-semibold border-b border-gray-200">Cycle</th>
                <th scope="col" className="px-3 py-2 text-xs text-gray-600 font-semibold border-b border-gray-200">Opened</th>
                <th scope="col" className="px-3 py-2 text-xs text-gray-600 font-semibold border-b border-gray-200">Reviews</th>
                <th scope="col" className="px-3 py-2 text-xs text-gray-600 font-semibold border-b border-gray-200">Signed off</th>
                <th scope="col" className="px-3 py-2 text-xs text-gray-600 font-semibold border-b border-gray-200">Status</th>
              </tr>
            </thead>
            <tbody>
              {history.map(c => {
                const pct = c.total ? Math.round((c.locked / c.total) * 100) : 0
                const complete = c.total > 0 && c.locked === c.total
                return (
                  <tr key={`${c.kind}-${c.period_year}-${c.period_quarter ?? 'a'}`}>
                    <th scope="row" className="px-3 py-2 text-left font-semibold border-b border-gray-100">{cycleLabel(c)}</th>
                    <td className="px-3 py-2 text-gray-600 border-b border-gray-100 whitespace-nowrap">{new Date(c.opened_at).toLocaleDateString()}</td>
                    <td className="px-3 py-2 border-b border-gray-100">{c.total}</td>
                    <td className="px-3 py-2 border-b border-gray-100">
                      <div className="flex items-center gap-2">
                        <div role="progressbar" aria-label="Signed off" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
                          className="w-[90px] h-2 bg-gray-200 rounded-full overflow-hidden">
                          <div className="h-full bg-green-700" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-sm">{c.locked} of {c.total}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100">
                      <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 whitespace-nowrap ${complete ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>
                        {complete ? 'Complete' : 'In progress'}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
