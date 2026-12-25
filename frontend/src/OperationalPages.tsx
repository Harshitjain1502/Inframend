import { useMemo, useState } from 'react'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowDownUp, ArrowUpRight, Download, FileBarChart, Plus, Search } from 'lucide-react'
import { API, api } from './apiClient'
import type { Inspection } from './types'

const statuses = ['Pending', 'Verified', 'Assigned', 'Completed']

function ErrorState({ message }: { message: string }) {
  return <div className="alert" role="alert"><AlertTriangle size={16} />{message}</div>
}

function InspectionTable({ rows }: { rows: Inspection[] }) {
  const navigate = useNavigate()
  if (!rows.length) return <div className="empty"><Search size={20} /><h3>No inspections match</h3><p>Clear a filter or create a new inspection.</p></div>
  return <div className="table-scroll"><table><thead><tr><th>Inspection</th><th>Road / area</th><th>Date</th><th>Damage</th><th>Severity</th><th>Priority</th><th>Estimate</th><th>Status</th><th /></tr></thead><tbody>
    {rows.map(record => <tr key={record.id} onClick={() => navigate(`/inspections/${record.id}`)} className="clickable-row">
      <td><b>{record.id}</b>{record.is_demo && <small className="demo-tag">DEMO</small>}</td>
      <td>{record.road_name}<small className="table-subline">{record.locality || 'Location not specified'}</small></td>
      <td>{record.inspection_date}</td>
      <td>{record.damage_type}</td>
      <td>{record.severity}/5</td>
      <td><span className={`badge ${record.priority_level.toLowerCase()}`}>{record.priority_score.toFixed(1)} · {record.priority_level}</span></td>
      <td>₹{record.estimated_cost.toLocaleString('en-IN')}</td>
      <td><span className={`status-badge ${record.status.toLowerCase().replace(' ', '-')}`}>{record.status}</span></td>
      <td><button className="icon-btn" aria-label={`Open ${record.id}`} onClick={event => { event.stopPropagation(); navigate(`/inspections/${record.id}`) }}><ArrowUpRight size={15} /></button></td>
    </tr>)}
  </tbody></table></div>
}

function Filters({ search, setSearch, status, setStatus, priority, setPriority }: {
  search: string; setSearch: (value: string) => void
  status: string; setStatus: (value: string) => void
  priority: string; setPriority: (value: string) => void
}) {
  return <div className="toolbar operational-filters"><label><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search road, area or inspection ID" /></label>
    <select value={status} onChange={event => setStatus(event.target.value)} aria-label="Filter by status"><option value="">All statuses</option>{statuses.map(value => <option key={value}>{value}</option>)}</select>
    <select value={priority} onChange={event => setPriority(event.target.value)} aria-label="Filter by priority"><option value="">All priorities</option><option>High</option><option>Medium</option><option>Low</option></select>
    <NavLink to="/inspections/new" className="btn primary"><Plus size={15} /> New inspection</NavLink>
  </div>
}

export function DashboardContent() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const query = new URLSearchParams({ limit: '200' })
  if (search) query.set('search', search)
  if (status) query.set('status', status)
  if (priority) query.set('priority_level', priority)
  const { data: stats, isLoading: statsLoading, error: statsError } = useQuery({ queryKey: ['stats'], queryFn: () => api<any>('/api/dashboard/stats') })
  const { data: rows = [], isLoading, error } = useQuery({ queryKey: ['operations', search, status, priority], queryFn: () => api<Inspection[]>(`/api/inspections?${query.toString()}`) })
  if (statsError || error) return <ErrorState message={(statsError || error) instanceof Error ? (statsError || error as Error).message : 'Could not load inspections.'} />
  const metrics = [
    ['Total inspections', stats?.total, 'all saved records'],
    ['High priority', stats?.high_priority, 'all open and completed'],
    ['Pending repairs', stats?.pending, 'pending, verified or assigned'],
    ['Open estimate', `₹${Math.round(stats?.pending_cost || 0).toLocaleString('en-IN')}`, 'not yet completed'],
    ['Total estimated', `₹${Math.round(stats?.estimated_expenditure || 0).toLocaleString('en-IN')}`, 'across all records'],
  ]
  return <div className="operations-dashboard">
    <div className="stat-grid">{metrics.map(([label, value, detail]) => <section className="stat" key={String(label)}><span>{label}</span><strong>{statsLoading ? '—' : value}</strong><small>{detail}</small></section>)}</div>
    <section className="panel operations-table-panel"><div className="panel-head"><div><span>FIELD REGISTER</span><h2>Recent inspections</h2></div><NavLink to="/history">Full history</NavLink></div>
      <Filters search={search} setSearch={setSearch} status={status} setStatus={setStatus} priority={priority} setPriority={setPriority} />
      {isLoading ? <div className="panel skeleton tall" /> : <InspectionTable rows={rows.slice(0, 12)} />}
    </section>
  </div>
}

export function HistoryContent() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const query = new URLSearchParams({ limit: '500' })
  if (search) query.set('search', search)
  if (status) query.set('status', status)
  if (priority) query.set('priority_level', priority)
  const { data = [], isLoading, error } = useQuery({ queryKey: ['history', search, status, priority], queryFn: () => api<Inspection[]>(`/api/inspections?${query.toString()}`) })
  return <>
    <Filters search={search} setSearch={setSearch} status={status} setStatus={setStatus} priority={priority} setPriority={setPriority} />
    {error ? <ErrorState message={error instanceof Error ? error.message : 'Could not load inspection history.'} /> : isLoading ? <div className="panel skeleton tall" /> : <section className="panel table-panel"><InspectionTable rows={data} /></section>}
  </>
}

export function PriorityContent() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('High')
  const query = new URLSearchParams({ limit: '500' })
  if (search) query.set('search', search)
  if (status) query.set('status', status)
  if (priority) query.set('priority_level', priority)
  const { data = [], isLoading, error } = useQuery({ queryKey: ['priority-queue', search, status, priority], queryFn: () => api<Inspection[]>(`/api/inspections?${query.toString()}`) })
  const ordered = useMemo(() => [...data].sort((a, b) => b.priority_score - a.priority_score), [data])
  return <>
    <div className="queue-note"><ArrowDownUp size={15} /> Ranked by documented severity, extent, traffic exposure, location impact and waiting time.</div>
    <Filters search={search} setSearch={setSearch} status={status} setStatus={setStatus} priority={priority} setPriority={setPriority} />
    {error ? <ErrorState message={error instanceof Error ? error.message : 'Could not load priority queue.'} /> : isLoading ? <div className="panel skeleton tall" /> : <section className="panel table-panel"><InspectionTable rows={ordered} /></section>}
  </>
}

export function DetailContent() {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const [actionError, setActionError] = useState('')
  const [saving, setSaving] = useState(false)
  const [photoSize, setPhotoSize] = useState({ width: 0, height: 0 })
  const { data: record, isLoading, error } = useQuery({ queryKey: ['detail', id], queryFn: () => api<Inspection>(`/api/inspections/${id}`), enabled: !!id })
  async function updateStatus(nextStatus: string) {
    setSaving(true); setActionError('')
    try {
      await api(`/api/inspections/${id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: nextStatus }) })
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['detail', id] }), queryClient.invalidateQueries({ queryKey: ['stats'] }), queryClient.invalidateQueries({ queryKey: ['operations'] }), queryClient.invalidateQueries({ queryKey: ['history'] })])
    } catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Status was not updated.') }
    finally { setSaving(false) }
  }
  if (isLoading) return <div className="panel skeleton tall" />
  if (error) return <ErrorState message={error instanceof Error ? error.message : 'Inspection could not be loaded.'} />
  if (!record) return <div className="empty"><h3>Inspection not found</h3><NavLink to="/history">Return to history</NavLink></div>
  function findingStyle(finding: NonNullable<Inspection['detections']>[number]) {
    if (!photoSize.width || !photoSize.height) return {}
    return {
      left: `${finding.bbox.x1 / photoSize.width * 100}%`,
      top: `${finding.bbox.y1 / photoSize.height * 100}%`,
      width: `${(finding.bbox.x2 - finding.bbox.x1) / photoSize.width * 100}%`,
      height: `${(finding.bbox.y2 - finding.bbox.y1) / photoSize.height * 100}%`,
    }
  }
  return <>
    {actionError && <ErrorState message={actionError} />}
    <div className="detail-grid operational-detail">
      <section className="panel detail-photo-panel"><div className="detail-photo">{record.original_image ? <><img src={`${API}${record.original_image}`} alt={`Road inspection ${record.id}`} onLoad={event => setPhotoSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />{record.detections?.filter(item => item.accepted && item.bbox.x2 > item.bbox.x1).map((finding, index) => <div key={index} className={`annotation-box ${finding.source === 'ai' ? 'model-box' : 'manual-box'}`} style={findingStyle(finding)} />)}</> : <div className="detail-photo-empty"><FileBarChart size={22} /><b>No inspection photo saved</b><span>This is a clearly labelled seed record.</span></div>}</div><div className="photo-caption">{record.is_demo && <span className="demo-tag">DEMO RECORD</span>}<span>{record.original_image ? 'Saved inspection photo' : 'No photo attached to this seed record'}</span></div></section>
      <section className="panel detail-info"><div className="detail-title-row"><div><span className={`priority-label ${record.priority_level.toLowerCase()}`}>{record.priority_level} priority · {record.priority_score.toFixed(1)}</span><h2>{record.road_name}</h2><p>{record.locality || 'Location not specified'} · {record.inspection_date}</p></div><span className="status-badge">{record.status}</span></div>
        <dl><dt>Damage</dt><dd>{record.damage_type}</dd><dt>Severity</dt><dd>{record.severity}/5</dd><dt>Estimated extent</dt><dd>{record.extent_m2.toFixed(2)} m²</dd><dt>Traffic exposure</dt><dd>{record.traffic}/5</dd><dt>Location impact</dt><dd>{record.proximity}/5</dd><dt>Days pending</dt><dd>{record.days_pending}</dd><dt>Repair estimate</dt><dd>₹{record.estimated_cost.toLocaleString('en-IN')}</dd><dt>Scoring basis</dt><dd>35% severity · 25% extent · 25% traffic · 10% location · 5% wait</dd></dl>
        <label className="status-field">Update status<select value={record.status} disabled={saving} onChange={event => updateStatus(event.target.value)}>{statuses.map(value => <option key={value}>{value}</option>)}</select></label>
        <div className="detail-actions"><a className="btn secondary" href={`${API}/api/reports/inspections/${id}/pdf`}><Download size={15} /> Inspection PDF</a><NavLink className="btn primary" to="/planner">Plan repair</NavLink></div>
      </section>
      <section className="panel findings-report"><div className="panel-head"><div><span>INSPECTOR REVIEW</span><h2>Findings and notes</h2></div></div>
        {record.detections?.length ? <div className="saved-findings">{record.detections.map((finding, index) => <div key={finding.id ?? index}><b>{finding.class_name}</b><span>{finding.source === 'ai' ? `Model candidate · ${(finding.confidence * 100).toFixed(1)}% confidence` : finding.source === 'demo' ? 'Inspector marked · Demo' : 'Inspector marked'}</span><small>{finding.accepted ? 'Accepted' : 'Rejected'}{finding.estimated_length_m || finding.estimated_width_m ? ` · ${finding.estimated_length_m?.toFixed(2)} m × ${finding.estimated_width_m?.toFixed(2)} m` : ''}</small></div>)}</div> : <p>No findings saved.</p>}
        <p className="inspector-notes">{record.notes || 'No inspector notes recorded.'}</p>
      </section>
    </div>
  </>
}

export function ReportsContent() {
  const { data = [], isLoading, error } = useQuery({ queryKey: ['reports'], queryFn: () => api<Inspection[]>('/api/inspections?limit=500') })
  return <>
    <div className="reports-toolbar"><div><span>REPORT EXPORTS</span><p>Exports contain saved records and inspector-entered findings.</p></div><a className="btn primary" href={`${API}/api/reports/inspections.csv`}><Download size={15} /> Download inspection CSV</a></div>
    {error ? <ErrorState message={error instanceof Error ? error.message : 'Could not load report records.'} /> : isLoading ? <div className="panel skeleton tall" /> : <section className="panel table-panel"><div className="panel-head"><div><span>{data.length} SAVED RECORDS</span><h2>Inspection report register</h2></div></div><InspectionTable rows={data} /></section>}
  </>
}

export function HomeContent() {
  const { data = [], isLoading, error } = useQuery({ queryKey: ['home-recent'], queryFn: () => api<Inspection[]>('/api/inspections?limit=200') })
  const recent = useMemo(() => [...data].sort((a, b) => (b.created_at || b.inspection_date).localeCompare(a.created_at || a.inspection_date)), [data])
  const featured = recent.find(record => !!record.original_image) || recent[0]
  if (error) return <ErrorState message={error instanceof Error ? error.message : 'Could not load saved inspections.'} />
  return <section className="home-records">
    <div className="home-register">
      <div className="home-section-head"><div><span>INSPECTION REGISTER</span><h2>Recent inspections</h2></div><NavLink to="/history">View inspections</NavLink></div>
      {isLoading ? <div className="skeleton tall" /> : <InspectionTable rows={recent.slice(0, 6)} />}
    </div>
    <aside className="home-record-preview">
      <div className="home-section-head"><div><span>RECORD PREVIEW</span><h2>{featured ? featured.road_name : 'No saved record'}</h2></div></div>
      {featured ? <>
        {featured.original_image ? <img src={`${API}${featured.original_image}`} alt={`Saved road photo for ${featured.road_name}`} /> : <div className="home-preview-empty"><FileBarChart size={20} /><span>No photo attached to this sample record</span></div>}
        <dl><dt>Area</dt><dd>{featured.locality || 'Not specified'}</dd><dt>Inspected</dt><dd>{featured.inspection_date}</dd><dt>Finding</dt><dd>{featured.damage_type}</dd><dt>Severity</dt><dd>{featured.severity}/5</dd><dt>Status</dt><dd>{featured.status}</dd></dl>
        {featured.is_demo && <small className="demo-disclosure">DEMO DATA · fictional sample record</small>}
        <NavLink className="record-open" to={`/inspections/${featured.id}`}>Open inspection details <ArrowUpRight size={14} /></NavLink>
      </> : <div className="home-preview-empty"><span>Inspection records will appear here after they are saved.</span><NavLink to="/inspections/new">Start an inspection</NavLink></div>}
    </aside>
  </section>
}