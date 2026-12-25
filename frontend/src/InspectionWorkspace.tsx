import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, ImagePlus, LoaderCircle, Plus, ScanLine, Trash2, UploadCloud } from 'lucide-react'
import { API, api } from './apiClient'
import type { Detection } from './types'

const damageTypes = ['Pothole', 'Longitudinal Crack', 'Transverse Crack', 'Alligator Crack', 'Other']
const steps = ['Evidence', 'Findings', 'Verify', 'Save']
const inspectionDateToday = new Date().toISOString().slice(0, 10)

type ModelStatus = { ready: boolean; weights_found: boolean; mode: 'model' | 'manual'; message: string }
type DrawPoint = { x: number; y: number }
type DraftFinding = Detection & { estimated_length_m: number; estimated_width_m: number }

export default function InspectionWorkspace() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const imageRef = useRef<HTMLImageElement>(null)
  const annotationRef = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [original, setOriginal] = useState('')
  const [annotated, setAnnotated] = useState('')
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 })
  const [findings, setFindings] = useState<DraftFinding[]>([])
  const [drawing, setDrawing] = useState<{ start: DrawPoint; current: DrawPoint } | null>(null)
  const [drawingEnabled, setDrawingEnabled] = useState(false)
  const [model, setModel] = useState<ModelStatus | null>(null)
  const [demoMode, setDemoMode] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({
    road_name: '',
    locality: '',
    inspection_date: inspectionDateToday,
    notes: '',
    damage_type: 'Pothole',
    severity: 3,
    extent_m2: 0,
    traffic: 3,
    proximity: 1,
    days_pending: 0,
    estimated_cost: 45000,
    latitude: '',
    longitude: '',
  })

  useEffect(() => {
    let active = true
    api<ModelStatus>('/api/model/status')
      .then(status => active && setModel(status))
      .catch(() => active && setModel({ ready: false, weights_found: false, mode: 'manual', message: 'Model status unavailable. Manual review remains available.' }))
    return () => { active = false }
  }, [])

  useEffect(() => () => {
    if (preview.startsWith('blob:')) URL.revokeObjectURL(preview)
  }, [preview])

  const factors = useMemo(() => ({
    severity: 35 * form.severity / 5,
    extent: 25 * Math.min(form.extent_m2, 2) / 2,
    traffic: 25 * form.traffic / 5,
    proximity: 10 * form.proximity / 5,
    pending: 5 * Math.min(form.days_pending, 30) / 30,
  }), [form])
  const score = Math.round(Object.values(factors).reduce((sum, value) => sum + value, 0) * 10) / 10
  const level = score >= 75 ? 'High' : score >= 50 ? 'Medium' : 'Low'

  function chooseFile(selected?: File) {
    if (!selected) return
    if (!['image/jpeg', 'image/png'].includes(selected.type)) {
      setError('Choose a JPG, JPEG or PNG road photo.')
      return
    }
    if (selected.size > 10 * 1024 * 1024) {
      setError('Photo must be 10 MB or smaller.')
      return
    }
    setError('')
    setNotice('')
    setFile(selected)
    setPreview(URL.createObjectURL(selected))
    setOriginal('')
    setAnnotated('')
    setFindings([])
    setDrawingEnabled(false)
  }

  async function persistPhoto() {
    if (original) return original
    if (!file) throw new Error('Upload a road photo first.')
    const body = new FormData()
    body.append('file', file)
    const result = await api<{ original_image: string }>('/api/uploads/road-photo', { method: 'POST', body })
    setOriginal(result.original_image)
    return result.original_image
  }

  async function analyzePhoto() {
    if (!file) return setError('Upload a road photo before analysis.')
    setDetecting(true)
    setError('')
    setNotice('Uploading photo and checking model readiness…')
    try {
      const body = new FormData()
      body.append('file', file)
      const result = await api<{ original_image: string; annotated_image: string | null; detections: Detection[]; mode: 'model' | 'manual'; message: string }>('/api/detect', { method: 'POST', body })
      setOriginal(result.original_image)
      setAnnotated(result.annotated_image || '')
      setDemoMode(result.mode === 'manual')
      setFindings((result.detections || []).map(item => ({ ...item, estimated_length_m: item.estimated_length_m || 0, estimated_width_m: item.estimated_width_m || 0 })))
      setNotice(result.message)
      if (result.mode === 'manual') setModel(current => current ? { ...current, ready: false, mode: 'manual' } : current)
      setStep(1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Photo analysis failed. Use manual review instead.')
    } finally {
      setDetecting(false)
    }
  }

  async function startDemoMode() {
    setError('')
    setNotice('Demo Mode uses your uploaded photo and inspector-drawn findings. No inference or confidence is simulated.')
    setDemoMode(true)
    try {
      await persistPhoto()
      setStep(1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the uploaded photo.')
    }
  }

  function pointFromEvent(event: PointerEvent<HTMLDivElement>): DrawPoint {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    }
  }

  function finishFinding(point: DrawPoint) {
    if (!drawing || !imageSize.width || !imageSize.height) return
    const left = Math.min(drawing.start.x, point.x)
    const top = Math.min(drawing.start.y, point.y)
    const right = Math.max(drawing.start.x, point.x)
    const bottom = Math.max(drawing.start.y, point.y)
    if (right - left < 0.012 || bottom - top < 0.012) {
      setDrawing(null)
      return
    }
    const newFinding: DraftFinding = {
      class_name: form.damage_type,
      confidence: 0,
      bbox: { x1: Math.round(left * imageSize.width), y1: Math.round(top * imageSize.height), x2: Math.round(right * imageSize.width), y2: Math.round(bottom * imageSize.height) },
      accepted: true,
      source: demoMode ? 'demo' : 'manual',
        estimated_length_m: 0,
        estimated_width_m: 0,
    }
    setFindings(current => [...current, newFinding])
    setForm(current => ({ ...current, extent_m2: Math.round((current.extent_m2 + newFinding.estimated_length_m * newFinding.estimated_width_m) * 100) / 100 }))
    setDrawing(null)
    setDrawingEnabled(false)
  }

  async function saveInspection(status: 'Pending' | 'Verified') {
    if (saving) return
    if (!file || !form.road_name.trim() || !form.locality.trim() || !form.inspection_date) {
      setError('Photo, road name, location and inspection date are required.')
      setStep(0)
      return
    }
    if (status === 'Verified' && !findings.some(item => item.accepted)) {
      setError('Add and accept at least one finding, or record a verified no-damage result.')
      setStep(1)
      return
    }
    setSaving(true)
    setError('')
    try {
      const image = await persistPhoto()
      const payload = {
        ...form,
        road_name: form.road_name.trim(),
        locality: form.locality.trim(),
        latitude: form.latitude ? Number(form.latitude) : null,
        longitude: form.longitude ? Number(form.longitude) : null,
        original_image: image,
        annotated_image: annotated || null,
        detections: findings,
        is_demo: demoMode,
        status,
      }
      const saved = await api<{ id: string }>('/api/inspections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      await queryClient.invalidateQueries({ queryKey: ['stats'] })
      await queryClient.invalidateQueries({ queryKey: ['recent'] })
      await queryClient.invalidateQueries({ queryKey: ['history'] })
      navigate(`/inspections/${saved.id}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Inspection was not saved.')
    } finally {
      setSaving(false)
    }
  }

  function findingStyle(finding: Detection) {
    if (!imageSize.width || !imageSize.height) return {}
    return {
      left: `${finding.bbox.x1 / imageSize.width * 100}%`,
      top: `${finding.bbox.y1 / imageSize.height * 100}%`,
      width: `${(finding.bbox.x2 - finding.bbox.x1) / imageSize.width * 100}%`,
      height: `${(finding.bbox.y2 - finding.bbox.y1) / imageSize.height * 100}%`,
    }
  }

  return (
    <div className="inspection-workspace">
      <div className="wizard-progress" aria-label="Inspection steps">
        {steps.map((label, index) => <button key={label} className={step === index ? 'active' : index < step ? 'done' : ''} onClick={() => index < step && setStep(index)} disabled={index > step}>
          <span>{index < step ? <Check size={14} /> : index + 1}</span>{label}
        </button>)}
      </div>
      {error && <div className="alert" role="alert"><AlertTriangle size={17} />{error}</div>}
      {notice && <div className={`workflow-notice ${demoMode ? 'demo' : ''}`}><span>{demoMode ? 'DEMO MODE' : model?.ready ? 'MODEL STATUS' : 'INSPECTION'}</span>{notice}</div>}

      {step === 0 && <section className="wizard-panel">
        <div className="panel-head"><div><span>STEP 01 · EVIDENCE</span><h2>Start an inspection</h2><p>Upload a road photo, then identify where and when it was inspected.</p></div></div>
        <div className="evidence-layout">
          <div className={`dropzone ${preview ? 'has-image' : ''}`} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); chooseFile(event.dataTransfer.files[0]) }}>
            <input id="road-photo" type="file" accept="image/jpeg,image/png" onChange={event => chooseFile(event.target.files?.[0])} />
            {preview ? <><img src={preview} alt="Selected road evidence" /><div className="image-actions"><label className="btn secondary" htmlFor="road-photo"><ImagePlus size={15} /> Replace photo</label><button className="btn danger" type="button" onClick={() => { setFile(null); setPreview(''); setOriginal(''); setFindings([]) }}><Trash2 size={15} /> Remove</button></div></> : <label className="upload-prompt" htmlFor="road-photo"><UploadCloud size={30} /><strong>Choose or drop a road photo</strong><span>JPG or PNG · up to 10 MB</span><small>Only the uploaded road image is used for findings.</small></label>}
          </div>
          <div className="form-grid evidence-fields">
            <label>Road name *<input value={form.road_name} onChange={event => setForm({ ...form, road_name: event.target.value })} placeholder="e.g. NH-48 service lane" required /></label>
            <label>Location / ward *<input value={form.locality} onChange={event => setForm({ ...form, locality: event.target.value })} placeholder="Area, city or ward" required /></label>
            <label>Inspection date *<input type="date" value={form.inspection_date} onChange={event => setForm({ ...form, inspection_date: event.target.value })} required /></label>
            <label className="span-2">Inspector notes<textarea value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} placeholder="Weather, lane direction, nearby landmark…" rows={3} /></label>
          </div>
        </div>
        <div className="wizard-actions"><button className="btn secondary" disabled={!file || !form.road_name.trim() || !form.locality.trim() || !form.inspection_date || saving} onClick={() => saveInspection('Pending')}>Save draft</button><span className="field-note">* Photo, road, location and date required</span><button className="btn primary" disabled={!file || !form.road_name.trim() || !form.locality.trim() || !form.inspection_date} onClick={() => setStep(1)}>Continue to findings <ChevronRight size={16} /></button></div>
      </section>}

      {step === 1 && <section className="wizard-panel">
        <div className="panel-head"><div><span>STEP 02 · REVIEW</span><h2>Inspect the road image</h2><p>Model boxes use actual inference. Draw additional regions directly on this photo.</p></div><span className={`model-pill ${model?.ready ? 'ready' : 'manual'}`}>{model?.ready ? 'MODEL READY' : 'MANUAL REVIEW'}</span></div>
        <div className="findings-layout">
          <div>
            <div className="annotation-tools"><label>Finding type<select value={form.damage_type} onChange={event => setForm({ ...form, damage_type: event.target.value })}>{damageTypes.map(type => <option key={type}>{type}</option>)}</select></label><span>Drag across a damaged area to mark it</span></div>
            <div ref={annotationRef} tabIndex={0} aria-label="Road photo annotation area" className={`annotation-stage ${drawingEnabled ? 'drawing-enabled' : ''}`} onPointerDown={event => { if (!drawingEnabled || event.button !== 0) return; const start = pointFromEvent(event); setDrawing({ start, current: start }); event.currentTarget.setPointerCapture(event.pointerId) }} onPointerMove={event => { if (!drawingEnabled || !drawing) return; const currentPoint = pointFromEvent(event); setDrawing(current => current ? { ...current, current: currentPoint } : null) }} onPointerUp={event => drawingEnabled && finishFinding(pointFromEvent(event))}>
              {preview && <img ref={imageRef} src={annotated ? `${API}${annotated}` : preview} alt="Road photo with verified regions" onLoad={event => setImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />}
              {findings.map((finding, index) => <div key={`${index}-${finding.bbox.x1}`} className={`annotation-box ${finding.accepted ? 'accepted' : 'rejected'} ${finding.source === 'ai' ? 'model-box' : 'manual-box'}`} style={findingStyle(finding)}><span>{finding.class_name}</span></div>)}
              {drawing && <div className="annotation-box drawing-box" style={{ left: `${Math.min(drawing.start.x, drawing.current.x) * 100}%`, top: `${Math.min(drawing.start.y, drawing.current.y) * 100}%`, width: `${Math.abs(drawing.current.x - drawing.start.x) * 100}%`, height: `${Math.abs(drawing.current.y - drawing.start.y) * 100}%` }} />}
            </div>
          </div>
          <div className="findings-panel">
            <div className="findings-header"><div><span>FINDINGS</span><strong>{findings.length}</strong></div><button className="btn secondary" onClick={analyzePhoto} disabled={detecting || !file}>{detecting ? <LoaderCircle className="spin" size={15} /> : <ScanLine size={15} />}{detecting ? 'Checking…' : 'Run model'}</button></div>
            <div className="demo-mode-control"><div><b>{model?.ready ? 'Manual Demo Mode' : 'Manual Review Mode'}</b><span>{model?.ready ? 'Use your uploaded photo and draw findings. No model output is simulated.' : 'Draw findings on your uploaded photo. No model output is simulated.'}</span></div><button className="btn secondary" onClick={startDemoMode} disabled={!file}>{model?.ready ? 'Start Demo Mode' : 'Use manual review'}</button></div>
            {!findings.length ? <div className="empty findings-empty"><ScanLine size={20} /><b>No findings yet</b><span>Run the model or draw a region on the photo. A no-damage result can also be verified.</span><button className="btn secondary" onClick={() => { setDemoMode(false); setForm(current => ({ ...current, damage_type: 'No visible damage', severity: 1, extent_m2: 0, estimated_cost: 0 })); setNotice('Inspector verified no visible damage. No model detection was reported.'); setFindings([{ class_name: 'No visible damage', confidence: 0, bbox: { x1: 0, y1: 0, x2: 0, y2: 0 }, accepted: true, source: 'manual', estimated_length_m: 0, estimated_width_m: 0 }]) }}>Verify no visible damage</button></div> : <div className="finding-list">{findings.map((finding, index) => <article className="finding-editor" key={`${index}-${finding.bbox.x1}`}>
              <div className="finding-heading"><span>REGION {String(index + 1).padStart(2, '0')} · {finding.source === 'ai' ? 'MODEL CANDIDATE' : demoMode ? 'DEMO ANNOTATION' : 'MANUAL'}</span><button className="icon-btn" aria-label={`Remove finding ${index + 1}`} onClick={() => setFindings(items => items.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={15} /></button></div>
              <label>Damage type<select value={finding.class_name} onChange={event => setFindings(items => items.map((item, itemIndex) => itemIndex === index ? { ...item, class_name: event.target.value } : item))}>{damageTypes.map(type => <option key={type}>{type}</option>)}{!damageTypes.includes(finding.class_name) && <option>{finding.class_name}</option>}</select></label>
              {finding.source === 'ai' && <span className="confidence-note">Model confidence: {(finding.confidence * 100).toFixed(1)}% · inspector verification required</span>}
              <div className="dimension-grid"><label>Length (m)<input type="number" min="0" step="0.01" value={finding.estimated_length_m} onChange={event => setFindings(items => items.map((item, itemIndex) => itemIndex === index ? { ...item, estimated_length_m: Number(event.target.value) } : item))} /></label><label>Width (m)<input type="number" min="0" step="0.01" value={finding.estimated_width_m} onChange={event => setFindings(items => items.map((item, itemIndex) => itemIndex === index ? { ...item, estimated_width_m: Number(event.target.value) } : item))} /></label></div>
              <div className="finding-actions"><button className={`status-choice ${finding.accepted ? 'selected' : ''}`} onClick={() => setFindings(items => items.map((item, itemIndex) => itemIndex === index ? { ...item, accepted: true } : item))}><Check size={14} /> Accept</button><button className={`status-choice ${!finding.accepted ? 'selected reject' : ''}`} onClick={() => setFindings(items => items.map((item, itemIndex) => itemIndex === index ? { ...item, accepted: false } : item))}>Reject</button></div>
            </article>)}</div>}
            <button className={`btn ${drawingEnabled ? 'primary' : 'secondary'} full`} onClick={() => { setDrawingEnabled(true); setNotice('Drawing tool active. Drag across the uploaded photo to add a finding.'); annotationRef.current?.focus(); }}><Plus size={15} /> {drawingEnabled ? 'Drawing mode active' : 'Add finding'}</button>
          </div>
        </div>
        <div className="wizard-actions"><button className="btn secondary" onClick={() => setStep(0)}><ChevronLeft size={16} /> Back to evidence</button><button className="btn primary" onClick={() => { setError(''); setStep(2) }}>Continue to verification <ChevronRight size={16} /></button></div>
      </section>}

      {step === 2 && <section className="wizard-panel">
        <div className="panel-head"><div><span>STEP 03 · VERIFIED INPUTS</span><h2>Set repair factors</h2><p>Priority is a planning aid, not an engineering standard. Confirm each field.</p></div></div>
        <div className="verification-grid">
          <div className="form-grid">
            <label>Primary damage type<select value={form.damage_type} onChange={event => setForm({ ...form, damage_type: event.target.value })}>{damageTypes.map(type => <option key={type}>{type}</option>)}</select></label>
            <label>Inspection date<input type="date" value={form.inspection_date} onChange={event => setForm({ ...form, inspection_date: event.target.value })} /></label>
            <label>Severity · {form.severity}/5<input type="range" min="1" max="5" value={form.severity} onChange={event => setForm({ ...form, severity: Number(event.target.value) })} /></label>
            <label>Damage extent · {form.extent_m2.toFixed(2)} m²<input type="number" min="0" step="0.05" value={form.extent_m2} onChange={event => setForm({ ...form, extent_m2: Math.max(0, Number(event.target.value)) })} /></label>
            <label>Traffic exposure · {form.traffic}/5<input type="range" min="1" max="5" value={form.traffic} onChange={event => setForm({ ...form, traffic: Number(event.target.value) })} /></label>
            <label>Location impact · {form.proximity}/5<input type="range" min="0" max="5" value={form.proximity} onChange={event => setForm({ ...form, proximity: Number(event.target.value) })} /></label>
            <label>Days awaiting repair<input type="number" min="0" value={form.days_pending} onChange={event => setForm({ ...form, days_pending: Math.max(0, Number(event.target.value)) })} /></label>
            <label>Estimated repair cost (INR)<input type="number" min="0" step="500" value={form.estimated_cost} onChange={event => setForm({ ...form, estimated_cost: Math.max(0, Number(event.target.value)) })} /></label>
            <label>Latitude<input type="number" min="-90" max="90" step="any" value={form.latitude} onChange={event => setForm({ ...form, latitude: event.target.value })} placeholder="Optional" /></label>
            <label>Longitude<input type="number" min="-180" max="180" step="any" value={form.longitude} onChange={event => setForm({ ...form, longitude: event.target.value })} placeholder="Optional" /></label>
            <label className="span-2">Inspector notes<textarea rows={3} value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
          </div>
          <aside className="priority-breakdown"><span>PRIORITY PREVIEW</span><strong className={`priority-number ${level.toLowerCase()}`}>{score}<small>/100</small></strong><b>{level} priority</b><div>{Object.entries(factors).map(([name, value]) => <div className="factor-row" key={name}><span>{({ severity: 'Severity', extent: 'Damage extent', traffic: 'Traffic exposure', proximity: 'Location impact', pending: 'Pending time' } as Record<string, string>)[name]}</span><b>{value.toFixed(1)}</b></div>)}</div><small>Weights: severity 35%, extent 25%, traffic 25%, location 10%, pending time 5%. Extent contribution caps at 2 m².</small></aside>
        </div>
        <div className="wizard-actions"><button className="btn secondary" onClick={() => setStep(1)}><ChevronLeft size={16} /> Back to findings</button><button className="btn primary" onClick={() => { setError(''); setStep(3) }}>Review verified record <ChevronRight size={16} /></button></div>
      </section>}

      {step === 3 && <section className="wizard-panel">
        <div className="panel-head"><div><span>STEP 04 · SAVE</span><h2>Confirm inspection record</h2><p>The record will be saved as Verified with its image and accepted findings.</p></div></div>
        <div className="save-summary"><div><span>Road</span><b>{form.road_name}</b></div><div><span>Location</span><b>{form.locality}</b></div><div><span>Inspection date</span><b>{form.inspection_date}</b></div><div><span>Findings</span><b>{findings.filter(item => item.accepted).length} accepted · {findings.filter(item => !item.accepted).length} rejected</b></div><div><span>Priority</span><b>{score} · {level}</b></div><div><span>Repair estimate</span><b>₹{form.estimated_cost.toLocaleString('en-IN')}</b></div></div>
        {demoMode && <p className="demo-disclosure">DEMO RECORD · Inspector-drawn findings on your uploaded photo. No inference or confidence score was simulated.</p>}
        <div className="wizard-actions"><button className="btn secondary" onClick={() => setStep(2)}><ChevronLeft size={16} /> Back to factors</button><button className="btn secondary" onClick={() => saveInspection('Pending')} disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : null}Save draft</button><button className="btn primary" onClick={() => saveInspection('Verified')} disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}{saving ? 'Saving…' : 'Verify inspection'}</button></div>
      </section>}
    </div>
  )
}