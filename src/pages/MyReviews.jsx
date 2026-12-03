import { useEffect, useState } from 'react'
import Page, { Todo } from '../components/Page'
import { useAuth } from '../context/AuthContext'
import {
  listPersonReviews, getReview, listAnswers, listComments, upsertAnswer, submitReview,
  getSignoff, signReview, listGoals, listCheckins, listProfiles,
} from '../lib/rev'
import { periodLabel, employeeStatusLabel } from '../lib/reviewLabels'

const STEPS = [
  ['draft', 'Your draft'],
  ['with_manager', 'With your manager'],
  ['awaiting_employee', 'Your sign-off'],
  ['locked', 'Complete'],
]

export default function MyReviews() {
  const { profile } = useAuth()
  const myEmail = profile.primary_email

  const [reviews, setReviews] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [review, setReview] = useState(null)
  const [answerByKey, setAnswerByKey] = useState({})
  const [commentByKey, setCommentByKey] = useState({})
  const [signoff, setSignoff] = useState(null)
  const [managerName, setManagerName] = useState(null)
  const [goals, setGoals] = useState(null)
  const [goalsError, setGoalsError] = useState(false)
  const [error, setError] = useState('')
  const [savingKey, setSavingKey] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [signing, setSigning] = useState(false)

  useEffect(() => {
    let cancelled = false
    listPersonReviews(myEmail)
      .then(rows => {
        if (cancelled) return
        setReviews(rows)
        if (rows.length > 0) setSelectedId(id => id || rows[0].id)
      })
      .catch(e => { if (!cancelled) setError(e.message) })
    return () => { cancelled = true }
  }, [myEmail])

  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    setReview(null)
    setSignoff(null)
    Promise.all([getReview(selectedId), listAnswers(selectedId), listComments(selectedId), getSignoff(selectedId)])
      .then(([r, answers, comments, s]) => {
        if (cancelled) return
        setReview(r)
        setAnswerByKey(Object.fromEntries(answers.map(a => [a.question_key, a.value])))
        setCommentByKey(Object.fromEntries(comments.map(c => [c.question_key, c.body])))
        setSignoff(s)
      })
      .catch(e => { if (!cancelled) setError(e.message) })
    return () => { cancelled = true }
  }, [selectedId])

  useEffect(() => {
    if (!review?.manager_email) { setManagerName(null); return }
    let cancelled = false
    listProfiles([review.manager_email])
      .then(rows => { if (!cancelled) setManagerName(rows[0]?.display_name || null) })
      .catch(() => { if (!cancelled) setManagerName(null) })
    return () => { cancelled = true }
  }, [review?.manager_email])

  useEffect(() => {
    let cancelled = false
    setGoals(null)
    setGoalsError(false)
    listGoals({ ownerEmail: myEmail, status: 'active' })
      .then(async list => {
        const withCheckins = await Promise.all(list.map(async g => {
          const checkins = await listCheckins(g.id).catch(() => [])
          return { ...g, latest: checkins[checkins.length - 1] }
        }))
        if (!cancelled) setGoals(withCheckins)
      })
      .catch(() => { if (!cancelled) { setGoals([]); setGoalsError(true) } })
    return () => { cancelled = true }
  }, [myEmail])

  async function saveAnswer(questionKey, value) {
    setSavingKey(questionKey)
    try {
      await upsertAnswer(selectedId, questionKey, value)
    } catch (e) {
      setError(e.message)
    } finally {
      setSavingKey(null)
    }
  }

  async function handleSubmit() {
    setSubmitting(true)
    setError('')
    try {
      await submitReview(selectedId)
      const [r, rows] = await Promise.all([getReview(selectedId), listPersonReviews(myEmail)])
      setReview(r)
      setReviews(rows)
    } catch (e) {
      setError(e.message)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSign(agree, note) {
    setSigning(true)
    setError('')
    try {
      await signReview(selectedId, agree, note)
      const [r, s, rows] = await Promise.all([getReview(selectedId), getSignoff(selectedId), listPersonReviews(myEmail)])
      setReview(r)
      setSignoff(s)
      setReviews(rows)
    } catch (e) {
      setError(e.message)
    } finally {
      setSigning(false)
    }
  }

  const managerLabel = managerName || review?.manager_email || 'your manager'

  if (reviews === null && !error) return <Page title="My reviews"><p className="text-gray-500">Loading…</p></Page>
  if (reviews && reviews.length === 0) {
    return <Page title="My reviews"><Todo>No reviews yet. They&rsquo;ll show up here once one is opened for you.</Todo></Page>
  }

  return (
    <Page title="My reviews">
      {error && <p role="alert" className="text-red-700 mb-4">{error}</p>}
      <div className="flex flex-wrap gap-6 items-start">
        <nav aria-label="My reviews" className="flex-none w-full sm:w-48 flex flex-col gap-1">
          {(reviews || []).map(r => (
            <button key={r.id} type="button" onClick={() => setSelectedId(r.id)}
              className={`text-left flex flex-col gap-0.5 rounded-lg px-3 py-2 border-l-[3px] transition-colors
                ${r.id === selectedId
                  ? 'border-brand text-brand bg-brand/[0.08] font-semibold'
                  : 'border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}>
              <span className="text-sm">{periodLabel(r.kind, r.period_year, r.period_quarter)}</span>
              <span className="text-xs">{employeeStatusLabel(r.status)}</span>
            </button>
          ))}
        </nav>

        {!review && !error && <p className="text-gray-500">Loading…</p>}

        {review && (
          <div className="flex-[999_1_480px] min-w-0 flex flex-col gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-brand m-0">{periodLabel(review.kind, review.period_year, review.period_quarter)}</h2>
              {review.status !== 'locked' && (
                <p className="text-sm text-gray-600 mt-1">
                  {review.manager_email
                    ? <>Your manager is {managerLabel}.</>
                    : <span className="text-amber-800">No manager is on file for you — ask an administrator.</span>}
                  {review.status === 'draft' && (
                    <> Questions marked with a red <span aria-hidden="true" className="text-red-700 font-bold">*</span> are required. Answer them before you submit.</>
                  )}
                </p>
              )}
              <StepsBar status={review.status} />
            </div>

            {review.status === 'draft' && (
              <AnswerForm review={review} answerByKey={answerByKey} savingKey={savingKey}
                onChange={(key, value) => setAnswerByKey(prev => ({ ...prev, [key]: value }))}
                onSave={saveAnswer} />
            )}

            {review.status === 'with_manager' && (
              <>
                {review.questions.map(q => (
                  <QuestionBlock key={q.key} question={q} answer={answerByKey[q.key]} showResponse={false} />
                ))}
                <section className="bg-white border border-gray-200 rounded-xl p-5">
                  <p className="text-sm text-gray-600 m-0">
                    Your review is with {managerLabel}. You&rsquo;ll see their response here, and be asked to
                    sign off, once they&rsquo;re done.
                  </p>
                </section>
              </>
            )}

            {review.status === 'awaiting_employee' && (
              <>
                {review.questions.map(q => (
                  <QuestionBlock key={q.key} question={q} answer={answerByKey[q.key]}
                    response={commentByKey[q.key]} showResponse managerLabel={managerLabel} />
                ))}
                <OverallComment body={commentByKey._overall} managerLabel={managerLabel} />
                <SignoffForm signing={signing} onSign={handleSign} />
              </>
            )}

            {review.status === 'locked' && (
              <LockedRecord review={review} answerByKey={answerByKey} commentByKey={commentByKey}
                signoff={signoff} managerLabel={managerLabel} />
            )}

            {review.status === 'draft' && (
              <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm text-gray-600">Submitting is final: you can&rsquo;t edit your answers afterward.</span>
                <button type="button" disabled={submitting || !review.manager_email} onClick={handleSubmit}
                  title={!review.manager_email ? 'No manager is on file for you — ask an administrator' : undefined}
                  className="bg-brand text-white rounded-lg px-5 py-2.5 text-sm font-semibold min-h-[44px] disabled:opacity-60">
                  {submitting ? 'Submitting…' : `Submit to ${managerLabel}`}
                </button>
              </div>
            )}
          </div>
        )}

        <aside aria-label="Your goals" className="flex-1 min-w-[260px] max-w-[340px] bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-lg font-semibold mb-1">Your goals</h2>
          <p className="text-xs text-gray-600 mb-3">Latest check-ins, for reference while you write.</p>
          {goalsError && <p className="text-sm text-gray-600">Goals unavailable.</p>}
          {!goalsError && goals === null && <p className="text-sm text-gray-500">Loading…</p>}
          {!goalsError && goals?.length === 0 && <p className="text-sm text-gray-600">No active goals.</p>}
          <div className="flex flex-col gap-3">
            {goals?.map(g => (
              <div key={g.id} className="flex flex-col gap-1">
                <div className="text-[15px] font-semibold">{g.title}</div>
                {g.latest ? (
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <span className="bg-gray-100 rounded-full px-2 py-0.5 text-xs font-semibold">{g.latest.status}</span>
                    <span>{g.latest.progress_pct ?? '—'}% complete</span>
                  </div>
                ) : <div className="text-sm text-gray-500">No check-ins yet</div>}
              </div>
            ))}
          </div>
        </aside>
      </div>
    </Page>
  )
}

function StepsBar({ status }) {
  const idx = STEPS.findIndex(([key]) => key === status)
  return (
    <ol className="flex flex-wrap gap-2 list-none p-0 mt-4">
      {STEPS.map(([key, label], i) => {
        const current = i === idx
        const done = i < idx
        return (
          <li key={key} aria-current={current ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm
              ${current ? 'bg-brand text-white border-brand font-semibold'
                : done ? 'bg-gray-100 text-gray-600 border-gray-300'
                : 'bg-white text-gray-600 border-gray-300'}`}>
            <span className="font-bold">{i + 1}</span>
            <span>{label}</span>
          </li>
        )
      })}
    </ol>
  )
}

function AnswerForm({ review, answerByKey, savingKey, onChange, onSave }) {
  return (
    <>
      {review.questions.map(q => (
        <section key={q.key} className="bg-white border border-gray-200 rounded-xl p-5 flex flex-col gap-2">
          <label htmlFor={`q-${q.key}`} className="text-base font-semibold">
            {q.position}. {q.prompt}
            {q.required && <span aria-hidden="true" className="text-red-700 font-bold"> *</span>}
          </label>
          {q.help_text && <p className="text-sm text-gray-600 m-0">{q.help_text}</p>}
          <AnswerInput question={q} value={answerByKey[q.key] || ''} saving={savingKey === q.key}
            onChange={v => onChange(q.key, v)} onSave={v => onSave(q.key, v)} />
        </section>
      ))}
    </>
  )
}

function AnswerInput({ question, value, saving, onChange, onSave }) {
  const id = `q-${question.key}`
  let input
  if (question.type === 'select') {
    input = (
      <select id={id} value={value}
        onChange={e => { onChange(e.target.value); onSave(e.target.value) }}
        className="border border-gray-400 rounded-lg px-3 min-h-[44px] bg-white w-full">
        <option value="">Choose one</option>
        {(question.options || []).map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    )
  } else if (question.type === 'short_text') {
    input = (
      <input id={id} type="text" maxLength={255} value={value}
        onChange={e => onChange(e.target.value)}
        onBlur={e => onSave(e.target.value)}
        className="border border-gray-400 rounded-lg px-3 min-h-[44px] w-full" />
    )
  } else {
    input = (
      <textarea id={id} rows={5} value={value}
        onChange={e => onChange(e.target.value)}
        onBlur={e => onSave(e.target.value)}
        className="border border-gray-400 rounded-lg p-3 w-full resize-y" />
    )
  }
  return (
    <div className="flex flex-col gap-1">
      {input}
      {saving && <span className="text-xs text-gray-500">Saving…</span>}
    </div>
  )
}

function QuestionBlock({ question, answer, response, showResponse, managerLabel }) {
  return (
    <section className="bg-white border border-gray-200 rounded-xl p-5 flex flex-col gap-3">
      <h2 className="text-base font-semibold m-0">{question.position}. {question.prompt}</h2>
      <div className="flex flex-wrap gap-4">
        <div className="flex-1 min-w-[240px]">
          {showResponse && <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1">Your answer</div>}
          <div className="bg-gray-100 border border-gray-200 rounded-lg p-3 text-[15px] whitespace-pre-wrap">
            {answer || <span className="text-gray-500 italic">No answer{question.required ? '' : ' (optional question)'}</span>}
          </div>
        </div>
        {showResponse && (
          <div className="flex-1 min-w-[240px]">
            <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1">{managerLabel}&rsquo;s response</div>
            <div className="bg-gray-100 border border-gray-200 rounded-lg p-3 text-[15px] whitespace-pre-wrap">
              {response || <span className="text-gray-500 italic">No response</span>}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function OverallComment({ body, managerLabel }) {
  return (
    <section className="bg-white border border-gray-200 rounded-xl p-5 flex flex-col gap-2">
      <h2 className="text-base font-semibold m-0">Overall comment from {managerLabel}</h2>
      <div className="bg-gray-100 border border-gray-200 rounded-lg p-3 text-[15px] whitespace-pre-wrap">
        {body || <span className="text-gray-500 italic">No overall comment</span>}
      </div>
    </section>
  )
}

function SignoffForm({ signing, onSign }) {
  const [agree, setAgree] = useState(null)
  const [note, setNote] = useState('')
  const noteRequired = agree === false

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-5 flex flex-col gap-3">
      <h2 className="text-base font-semibold m-0">Your sign-off</h2>
      <div role="radiogroup" aria-label="Do you agree with this review?" className="flex gap-4">
        <label className="flex items-center gap-2 text-[15px]">
          <input type="radio" name="agree" checked={agree === true} onChange={() => setAgree(true)} className="w-5 h-5" />
          Agree
        </label>
        <label className="flex items-center gap-2 text-[15px]">
          <input type="radio" name="agree" checked={agree === false} onChange={() => setAgree(false)} className="w-5 h-5" />
          Disagree
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Note {noteRequired
          ? <span aria-hidden="true" className="text-red-700 font-bold">*</span>
          : <span className="font-normal text-gray-600">(optional)</span>}
        <textarea rows={3} value={note} onChange={e => setNote(e.target.value)}
          className="border border-gray-400 rounded-lg p-3 font-normal resize-y" />
      </label>
      <p className="text-sm text-gray-600 m-0">
        Signing off locks this review. You won&rsquo;t be able to change your answers or this sign-off afterward.
      </p>
      <button type="button" disabled={signing || agree === null || (noteRequired && !note.trim())}
        onClick={() => onSign(agree, note)}
        className="self-start bg-brand text-white rounded-lg px-5 py-2.5 text-sm font-semibold min-h-[44px] disabled:opacity-60">
        {signing ? 'Signing…' : 'Sign off'}
      </button>
    </section>
  )
}

function LockedRecord({ review, answerByKey, commentByKey, signoff, managerLabel }) {
  return (
    <>
      <p className="text-sm text-gray-600 -mt-2">
        Locked {new Date(review.locked_at).toLocaleDateString()}. This record can&rsquo;t be changed.
      </p>
      {review.questions.map(q => (
        <QuestionBlock key={q.key} question={q} answer={answerByKey[q.key]}
          response={commentByKey[q.key]} showResponse managerLabel={managerLabel} />
      ))}
      <OverallComment body={commentByKey._overall} managerLabel={managerLabel} />
      <section className="bg-white border border-gray-200 rounded-xl p-5 flex flex-col gap-2">
        <h2 className="text-base font-semibold m-0">Your sign-off</h2>
        {signoff && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${signoff.agreed ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900'}`}>
                {signoff.agreed ? 'Agreed' : 'Disagreed'}
              </span>
              <span className="text-sm text-gray-600">Signed {new Date(signoff.signed_at).toLocaleDateString()}</span>
            </div>
            {signoff.note && <div className="bg-gray-100 border border-gray-200 rounded-lg p-3 text-[15px] whitespace-pre-wrap">{signoff.note}</div>}
          </>
        )}
      </section>
      {review.content_hash && (
        <p className="text-xs text-gray-500">
          Record fingerprint (SHA-256): {review.content_hash.slice(0, 6)}&hellip;{review.content_hash.slice(-4)}
        </p>
      )}
    </>
  )
}
