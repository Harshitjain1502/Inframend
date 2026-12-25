import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  HashRouter,
  NavLink,
  Route,
  Routes,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  ScanLine,
  ListChecks,
  Calculator,
  MapPinned,
  History as HistoryIcon,
  FileBarChart,
  Menu,
  X,
  Plus,
  ChevronRight,
  ChevronDown,
  UploadCloud,
  Search,
  Download,
  Check,
  AlertTriangle,
  IndianRupee,
  Gauge,
  Wrench,
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import type { Inspection, Detection } from "./types";
import { API, api } from "./apiClient";
import InspectionWorkspace from "./InspectionWorkspace";
import {
  DashboardContent,
  DetailContent,
  HistoryContent,
  HomeContent,
  PriorityContent,
  ReportsContent,
} from "./OperationalPages";

const RoadScene = lazy(() => import("./RoadScene"));
const qc = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
const inspectionDateToday = new Date().toISOString().slice(0, 10);
const headerDateLabel = new Date().toLocaleDateString("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});
const homeDemoStages = [
  { label: "3D ROAD PREVIEW", title: "Illustrative road scene", detail: "Visual preview only · no model inference" },
  { label: "INSPECTOR REVIEW", title: "Review every finding", detail: "Run the model on a photo or mark damage manually" },
  { label: "REPAIR PLANNING", title: "Use verified evidence", detail: "Priority values come from saved inspection inputs" },
];

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <NavLink to="/" className="logo-wrap" aria-label="InfraMend home">
      <svg viewBox="0 0 44 44" aria-label="InfraMend logo">
        <rect x="1" y="1" width="42" height="42" rx="12" fill="#222d29" />
        <path
          className="logo-road"
          d="M14 34V15c0-5 4-9 9-9h7"
          fill="none"
          stroke="#8BD8B2"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path d="M21 34V20h9" fill="none" stroke="#9ABBD2" strokeWidth="3" />
        <path
          d="M9 34h19"
          stroke="#EFF3ED"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      {!compact && (
        <div>
          <b>InfraMend</b>
          <small>ROAD INTELLIGENCE</small>
        </div>
      )}
    </NavLink>
  );
}

function PublicNav() {
  const [open, setOpen] = useState(false);
  const [solutions, setSolutions] = useState(false);
  return (
    <header className="public-nav">
      <Logo />
      <button
        className="icon-btn mobile-only"
        onClick={() => setOpen(!open)}
        aria-label="Toggle navigation"
      >
        {open ? <X /> : <Menu />}
      </button>
      <nav className={open ? "open" : ""}>
        <NavLink to="/" onClick={() => setOpen(false)}>
          Home
        </NavLink>
        <div className="nav-dropdown" onMouseLeave={() => setSolutions(false)}>
          <button
            className="nav-dropdown-trigger"
            onClick={() => setSolutions(!solutions)}
            aria-expanded={solutions}
          >
            Solutions <ChevronDown size={14} />
          </button>
          {solutions && (
            <div className="nav-dropdown-menu">
              <div className="dropdown-road-preview">
                <div className="dropdown-road">
                  <i />
                  <b />
                  <span />
                </div>
                <small>LIVE WORKFLOW</small>
              </div>
              <div className="dropdown-links">
                <NavLink
                  to="/inspections/new"
                  onClick={() => {
                    setSolutions(false);
                    setOpen(false);
                  }}
                >
                  <span>01</span>
                  <div>
                    <b>New Inspection</b>
                    <small>Upload and verify damage</small>
                  </div>
                  <ChevronRight size={15} />
                </NavLink>
                <NavLink
                  to="/priority"
                  onClick={() => {
                    setSolutions(false);
                    setOpen(false);
                  }}
                >
                  <span>02</span>
                  <div>
                    <b>Priority Queue</b>
                    <small>Rank repairs by urgency</small>
                  </div>
                  <ChevronRight size={15} />
                </NavLink>
                <NavLink
                  to="/planner"
                  onClick={() => {
                    setSolutions(false);
                    setOpen(false);
                  }}
                >
                  <span>03</span>
                  <div>
                    <b>Budget Planner</b>
                    <small>Optimize maintenance spend</small>
                  </div>
                  <ChevronRight size={15} />
                </NavLink>
              </div>
            </div>
          )}
        </div>
        <NavLink to="/dashboard" onClick={() => setOpen(false)}>
          Dashboard
        </NavLink>
        <NavLink to="/history" onClick={() => setOpen(false)}>
          History
        </NavLink>
      </nav>
      <NavLink to="/inspections/new" className="btn primary nav-cta">
        Start Inspection <ArrowRight size={16} />
      </NavLink>
    </header>
  );
}

export function LegacyHome() {
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [replayKey, setReplayKey] = useState(0);
  const [demoStage, setDemoStage] = useState(0);
  useEffect(() => {
    if (!demoPlaying) return;
    const timer = window.setInterval(
      () => setDemoStage((stage) => (stage + 1) % homeDemoStages.length),
      4200,
    );
    return () => window.clearInterval(timer);
  }, [demoPlaying, replayKey]);
  function replayDemo() {
    setDemoStage(0);
    setReplayKey((key) => key + 1);
    setDemoPlaying(true);
  }
  return (
    <>
      <PublicNav />
      <main className="home-page">
        <section className="hero">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.2, 0.75, 0.25, 1] }}
            className="hero-copy"
          >
            <span className="eyebrow">
              <span /> FIELD OPERATIONS · ROAD INTELLIGENCE
            </span>
            <h1>
              Clearer roads. <em>Smarter repairs.</em>
            </h1>
            <p>
              Turn road photos into verified damage reports, clear repair
              priorities and budget-ready plans.
            </p>
            <div className="hero-actions">
              <NavLink to="/inspections/new" className="btn primary">
                Start an inspection <ArrowRight size={17} />
              </NavLink>
              <NavLink to="/dashboard" className="btn secondary">
                Explore dashboard
              </NavLink>
            </div>
            <div className="hero-workflow">
              <span>INSPECT</span>
              <i />
              <span>VERIFY</span>
              <i />
              <span>PRIORITIZE</span>
            </div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, scale: 0.975 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, ease: [0.2, 0.75, 0.25, 1] }}
            className="hero-visual"
          >
            <Suspense
              fallback={
                <div className="scene-fallback">Preparing road simulation…</div>
              }
            >
              <RoadScene playing={demoPlaying} replayKey={replayKey} />
            </Suspense>
            <div className="scene-topline">
              <span>
                <i className={demoPlaying ? "scene-live" : "scene-paused"} />
                {demoPlaying ? "3D MODEL PLAYING" : "3D MODEL PAUSED"}
              </span>
              <span>ILLUSTRATIVE ROAD MODEL</span>
            </div>
            <motion.div
              key={demoStage}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28 }}
              className="scene-readout"
            >
              <span>{homeDemoStages[demoStage].label}</span>
              <strong>{homeDemoStages[demoStage].title}</strong>
              <small>{homeDemoStages[demoStage].detail}</small>
            </motion.div>
            <div className="scene-toolbar">
              <button
                type="button"
                onClick={() => setDemoPlaying(!demoPlaying)}
                aria-label={demoPlaying ? "Pause scan" : "Play scan"}
                title={demoPlaying ? "Pause scan" : "Play scan"}
              >
                {demoPlaying ? <Pause size={14} /> : <Play size={14} />}
              </button>
              <button
                type="button"
                onClick={replayDemo}
                aria-label="Replay scan"
                title="Replay scan"
              >
                <RotateCcw size={14} />
              </button>
              <div className="scene-progress">
                <i
                  style={{
                    animationPlayState: demoPlaying ? "running" : "paused",
                  }}
                />
              </div>
            </div>
            <div className="scene-caption">
              <ScanLine size={15} />
              <span>Interactive road model</span>
              <b>DEMO</b>
            </div>
          </motion.div>
          <div className="hero-scroll-cue">
            <span>SCROLL TO EXPLORE</span>
            <i />
          </div>
        </section>
        <motion.section
          className="process"
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.18 }}
          transition={{ duration: 0.6 }}
        >
          <div className="section-heading">
            <span>THE WORKFLOW</span>
            <h2>One clear route from evidence to action.</h2>
            <p>
              Every step keeps the inspection traceable and the next decision in
              view.
            </p>
          </div>
          <div className="process-grid">
            {[
              ["01", "Upload", "Add a road photo and location."],
              ["02", "Detect", "Surface damage for review."],
              ["03", "Prioritize", "Weigh severity, traffic and impact."],
              ["04", "Plan", "Fit the repair queue to budget."],
            ].map((item, index) => (
              <motion.article
                className="process-card"
                key={item[0]}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.42, delay: index * 0.08 }}
              >
                <span>{item[0]}</span>
                <div>
                  <h3>{item[1]}</h3>
                  <p>{item[2]}</p>
                </div>
                {index < 3 && (
                  <ChevronRight className="process-arrow" size={17} />
                )}
              </motion.article>
            ))}
          </div>
        </motion.section>
        <motion.section
          className="capabilities"
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.16 }}
          transition={{ duration: 0.6 }}
        >
          <div className="section-heading">
            <span>BUILT FOR FIELD TEAMS</span>
            <h2>Confident decisions, without the busywork.</h2>
            <p>
              One workspace for inspection evidence, repair urgency and
              maintenance spend.
            </p>
          </div>
          <div className="cap-grid">
            {[
              [
                ScanLine,
                "Damage detection",
                "Find potholes and cracks in road imagery.",
              ],
              [
                Check,
                "Inspector review",
                "Confirm or correct findings before saving.",
              ],
              [Gauge, "Transparent priority", "See how urgency is calculated."],
              [
                Calculator,
                "Budget planning",
                "Compare repair plans against available funds.",
              ],
            ].map(([Icon, title, description], index) => {
              const FeatureIcon = Icon as typeof ScanLine;
              return (
                <motion.article
                  key={title as string}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: index * 0.07 }}
                  whileHover={{ y: -5 }}
                >
                  <span className="cap-index">0{index + 1}</span>
                  <FeatureIcon size={20} />
                  <h3>{title as string}</h3>
                  <p>{description as string}</p>
                </motion.article>
              );
            })}
          </div>
        </motion.section>
        <motion.section
          className="final-cta"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.5 }}
        >
          <div>
            <span>READY FOR THE NEXT INSPECTION?</span>
            <h2>Make the next repair decision clearer.</h2>
          </div>
          <NavLink to="/inspections/new" className="btn primary">
            Create inspection <ArrowRight size={17} />
          </NavLink>
        </motion.section>
      </main>
    </>
  );
}

function Home() {
  const [playing, setPlaying] = useState(true);
  const [replayKey, setReplayKey] = useState(0);
  return (
    <>
      <PublicNav />
      <main className="home-page field-home">
        <section className="home-intro">
          <div className="home-intro-copy">
            <span className="eyebrow">INFRASTRUCTURE OPERATIONS</span>
            <h1>Road inspection &amp; repair planning.</h1>
            <p>Record road evidence, verify damage and plan repairs against the available budget.</p>
            <div className="hero-actions">
              <NavLink to="/inspections/new" className="btn primary">Start inspection <ArrowRight size={16} /></NavLink>
              <NavLink to="/history" className="btn secondary">View inspections</NavLink>
            </div>
          </div>
          <section className="home-model-preview" aria-label="Illustrative road model">
            <div className="home-model-head">
              <span>SIMULATION · NOT LIVE INSPECTION DATA</span>
              <div>
                <button className="icon-btn" type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause road model" : "Play road model"} title={playing ? "Pause road model" : "Play road model"}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
                <button className="icon-btn" type="button" onClick={() => { setReplayKey(value => value + 1); setPlaying(true); }} aria-label="Replay road model" title="Replay road model"><RotateCcw size={14} /></button>
              </div>
            </div>
            <div className="home-model-canvas"><Suspense fallback={<div className="scene-fallback">Loading road model…</div>}><RoadScene playing={playing} replayKey={replayKey} /></Suspense></div>
            <p>Illustrative 3D model · no road record is being scanned</p>
          </section>
        </section>
        <HomeContent />
      </main>
    </>
  );
}

const navItems = [
  ["Overview", "/dashboard", LayoutDashboard],
  ["New Inspection", "/inspections/new", Plus],
  ["Priority Queue", "/priority", ListChecks],
  ["Budget Planner", "/planner", Calculator],
  ["Road Map", "/map", MapPinned],
  ["Inspection History", "/history", HistoryIcon],
  ["Reports", "/reports", FileBarChart],
];
function Shell({ title, children }: { title: string; children: any }) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className={`app-shell ${collapsed ? "collapsed" : ""}`}>
      <aside>
        <div className="side-logo">
          <Logo compact={collapsed} />
        </div>
        <nav>
          {navItems.map(([n, p, I]: any) => (
            <NavLink key={p} to={p} title={n}>
              <I size={19} />
              <span>{n}</span>
            </NavLink>
          ))}
        </nav>
        <button
          className="collapse"
          onClick={() => setCollapsed(!collapsed)}
          aria-label="Collapse sidebar"
        >
          {collapsed ? <ChevronRight /> : <X />}
        </button>
      </aside>
      <div className="app-main">
        <header className="app-header">
          <div>
            <span className="breadcrumbs">InfraMend / {title}</span>
            <h1>{title}</h1>
          </div>
          <div className="header-meta">
            <span className="live-dot" /> Live database{" "}
            <span>
              {headerDateLabel}
            </span>
          </div>
        </header>
        <div className="page-content">{children}</div>
      </div>
    </div>
  );
}

export function LegacyDashboard() {
  const { data: stats, isLoading } = useQuery({
    queryKey: ["stats"],
    queryFn: () => api("/api/dashboard/stats"),
  });
  const { data: items = [] } = useQuery({
    queryKey: ["recent"],
    queryFn: () => api("/api/inspections?limit=30"),
  });
  const priorityData = [
    ["High", "High"],
    ["Medium", "Medium"],
    ["Low", "Low"],
  ].map(([n, k]) => ({
    name: n,
    value: items.filter((r: Inspection) => r.priority_level === k).length,
  }));
  const damageData = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach((r: Inspection) =>
      m.set(r.damage_type, (m.get(r.damage_type) || 0) + 1),
    );
    return [...m].map(([name, value]) => ({ name, value }));
  }, [items]);
  return (
    <Shell title="Overview">
      <div className="stat-grid">
        {isLoading
          ? [0, 1, 2, 3, 4].map((i) => (
              <div className="stat skeleton" key={i} />
            ))
          : [
              ["Total inspections", stats.total, LayoutDashboard],
              ["Pending repairs", stats.pending, Wrench],
              ["High priority", stats.high, AlertTriangle],
              ["Completed", stats.completed, Check],
              [
                "Pending cost",
                `₹${Math.round(stats.pending_cost).toLocaleString("en-IN")}`,
                IndianRupee,
              ],
            ].map(([l, v, I]: any) => (
              <div className="stat" key={l}>
                <div className="stat-icon">
                  <I size={18} />
                </div>
                <span>{l}</span>
                <strong>{v}</strong>
              </div>
            ))}
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <span>Priority distribution</span>
              <h3>Repair queue</h3>
            </div>
          </div>
          <div className="chart">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={priorityData}
                  dataKey="value"
                  innerRadius={58}
                  outerRadius={82}
                  paddingAngle={4}
                >
                  {priorityData.map((_, i) => (
                    <Cell key={i} fill={["#FF646B", "#F5B84B", "#24D3C5"][i]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <span>Damage types</span>
          </div>
          <div className="chart">
            <ResponsiveContainer>
              <BarChart data={damageData}>
                <XAxis dataKey="name" hide />
                <YAxis />
                <Tooltip />
                <Bar dataKey="value" fill="#55A8FF" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="panel wide">
          <div className="panel-head">
            <div>
              <span>Recent activity</span>
              <h3>Latest inspections</h3>
            </div>
            <NavLink to="/history">View all</NavLink>
          </div>
          <Table rows={items.slice(0, 6)} />
        </section>
        <section className="panel">
          <div className="panel-head">
            <span>Quick action</span>
          </div>
          <div className="quick-action">
            <div className="quick-icon">
              <Plus />
            </div>
            <h3>Create a new inspection</h3>
            <p>Upload evidence, verify damage and calculate priority.</p>
            <NavLink to="/inspections/new" className="btn primary">
              New Inspection
            </NavLink>
          </div>
        </section>
      </div>
    </Shell>
  );
}

function Dashboard() {
  return (
    <Shell title="Overview">
      <DashboardContent />
    </Shell>
  );
}

function Table({ rows }: { rows: Inspection[] }) {
  const navigate = useNavigate();
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Inspection</th>
            <th>Location</th>
            <th>Damage</th>
            <th>Priority</th>
            <th>Cost</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <b>{r.id}</b>
                {r.is_demo && <small className="demo-tag">DEMO</small>}
              </td>
              <td>{r.road_name}</td>
              <td>{r.damage_type}</td>
              <td>
                <span className={`badge ${r.priority_level.toLowerCase()}`}>
                  {r.priority_score} · {r.priority_level}
                </span>
              </td>
              <td>₹{r.estimated_cost.toLocaleString("en-IN")}</td>
              <td>{r.status}</td>
              <td>
                <button
                  className="icon-btn"
                  onClick={() => navigate(`/inspections/${r.id}`)}
                  aria-label="View inspection"
                >
                  <ChevronRight />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <div className="empty">
          <Search />
          <h3>No inspections found</h3>
          <p>Create a record or adjust your filters.</p>
        </div>
      )}
    </div>
  );
}

export function LegacyNewInspection() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [detecting, setDetecting] = useState(false);
  const [detections, setDetections] = useState<Detection[]>([]);
  const [original, setOriginal] = useState("");
  const [annotated, setAnnotated] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    road_name: "",
    locality: "",
    damage_type: "Pothole",
    severity: 3,
    traffic: 3,
    proximity: 1,
    days_pending: 0,
    estimated_cost: 50000,
    inspection_date: inspectionDateToday,
    latitude: "",
    longitude: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const score = useMemo(() => {
    const s =
      (40 * form.severity) / 5 +
      (30 * form.traffic) / 5 +
      (20 * form.proximity) / 5 +
      (10 * Math.min(form.days_pending, 30)) / 30;
    return Math.round(s * 10) / 10;
  }, [form]);
  const level = score >= 75 ? "High" : score >= 50 ? "Medium" : "Low";
  function selectFile(f?: File) {
    if (!f) return;
    if (!["image/jpeg", "image/png"].includes(f.type)) {
      setError("Choose a JPG, JPEG or PNG image");
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      setError("Image must be smaller than 10 MB");
      return;
    }
    setError("");
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }
  async function detect() {
    if (!file) {
      setError("Upload an image first");
      return;
    }
    setDetecting(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await api("/api/detect", { method: "POST", body: fd });
      setOriginal(r.original_image);
      setAnnotated(r.annotated_image || "");
      setDetections(r.detections || []);
      if (!r.detections?.length) setError(r.message);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setDetecting(false);
    }
  }
  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...form,
        latitude: form.latitude ? Number(form.latitude) : null,
        longitude: form.longitude ? Number(form.longitude) : null,
        original_image: original,
        annotated_image: annotated,
        detections,
      };
      const r = await api("/api/inspections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      navigate(`/inspections/${r.id}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  const steps = ["Upload", "Detect", "Verify", "Priority", "Save"];
  return (
    <Shell title="New Inspection">
      <div className="wizard">
        <div className="wizard-progress">
          {steps.map((s, i) => (
            <button
              key={s}
              className={i === step ? "active" : i < step ? "done" : ""}
              onClick={() => i < step && setStep(i)}
            >
              <span>{i < step ? <Check size={14} /> : i + 1}</span>
              {s}
            </button>
          ))}
        </div>
        {error && (
          <div className="alert">
            <AlertTriangle size={17} />
            {error}
          </div>
        )}
        {step === 0 && (
          <section className="wizard-panel">
            <div className="panel-head">
              <div>
                <span>Step 1</span>
                <h2>Upload road evidence</h2>
              </div>
            </div>
            <div
              className={`dropzone ${preview ? "has-image" : ""}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => selectFile(e.dataTransfer.files[0])}
            >
              <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={(e) => selectFile(e.target.files?.[0])}
                id="file-input"
              />
              <label htmlFor="file-input">
                {preview ? (
                  <img src={preview} alt="Selected road" />
                ) : (
                  <>
                    <UploadCloud />
                    <h3>Drop a road photograph here</h3>
                    <p>JPG, JPEG or PNG · Maximum 10 MB</p>
                    <span className="btn secondary">Browse files</span>
                  </>
                )}
              </label>
              {preview && (
                <div className="image-actions">
                  <button
                    className="btn secondary"
                    onClick={() =>
                      document.getElementById("file-input")?.click()
                    }
                  >
                    Replace
                  </button>
                  <button
                    className="btn danger"
                    onClick={() => {
                      setFile(null);
                      setPreview("");
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
            <div className="wizard-actions">
              <span />
              <button
                className="btn primary"
                disabled={!file}
                onClick={() => setStep(1)}
              >
                Continue <ChevronRight size={16} />
              </button>
            </div>
          </section>
        )}
        {step === 1 && (
          <section className="wizard-panel">
            <div className="panel-head">
              <div>
                <span>Step 2</span>
                <h2>Detect damage</h2>
              </div>
              <button
                className="btn primary"
                onClick={detect}
                disabled={detecting}
              >
                {detecting ? "Scanning…" : "Detect Damage"}
              </button>
            </div>
            <div className="detect-grid">
              <div>
                {preview && (
                  <img
                    src={API + (annotated || original) || preview}
                    alt="Detection preview"
                  />
                )}
              </div>
              <div className="detection-list">
                <h3>Detected regions</h3>
                {detections.length ? (
                  detections.map((d, i) => (
                    <div className="detection-row" key={i}>
                      <div>
                        <b>{d.class_name}</b>
                        <span>
                          {Math.round(d.confidence * 100)}% confidence
                        </span>
                      </div>
                      <button
                        onClick={() =>
                          setDetections(
                            detections.map((x, j) =>
                              j === i ? { ...x, accepted: !x.accepted } : x,
                            ),
                          )
                        }
                        className={d.accepted ? "accepted" : "rejected"}
                      >
                        {d.accepted ? "Accepted" : "Rejected"}
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="empty-inline">
                    No real detections yet. Run detection or continue manually.
                  </div>
                )}
                <button
                  className="btn secondary"
                  onClick={() =>
                    setDetections([
                      ...detections,
                      {
                        class_name: "Pothole",
                        confidence: 0,
                        bbox: { x1: 0, y1: 0, x2: 0, y2: 0 },
                        accepted: true,
                        source: "manual",
                      },
                    ])
                  }
                >
                  + Add missed damage
                </button>
              </div>
            </div>
            <div className="wizard-actions">
              <button className="btn secondary" onClick={() => setStep(0)}>
                Back
              </button>
              <button className="btn primary" onClick={() => setStep(2)}>
                Continue <ChevronRight size={16} />
              </button>
            </div>
          </section>
        )}
        {step === 2 && (
          <section className="wizard-panel">
            <div className="panel-head">
              <div>
                <span>Step 3</span>
                <h2>Inspector verification</h2>
              </div>
            </div>
            <div className="form-grid">
              <label>
                Road name
                <input
                  value={form.road_name}
                  onChange={(e) =>
                    setForm({ ...form, road_name: e.target.value })
                  }
                />
              </label>
              <label>
                Locality or area
                <input
                  value={form.locality}
                  onChange={(e) =>
                    setForm({ ...form, locality: e.target.value })
                  }
                />
              </label>
              <label>
                Verified damage type
                <select
                  value={form.damage_type}
                  onChange={(e) =>
                    setForm({ ...form, damage_type: e.target.value })
                  }
                >
                  <option>Pothole</option>
                  <option>Longitudinal Crack</option>
                  <option>Transverse Crack</option>
                  <option>Alligator Crack</option>
                </select>
              </label>
              <label>
                Inspection date
                <input
                  type="date"
                  value={form.inspection_date}
                  onChange={(e) =>
                    setForm({ ...form, inspection_date: e.target.value })
                  }
                />
              </label>
              {[
                ["severity", "Severity", 1, 5],
                ["traffic", "Traffic", 1, 5],
                ["proximity", "Sensitive location impact", 0, 5],
                ["days_pending", "Days pending", 0, 365],
              ].map(([k, l, min, max]: any) => (
                <label key={k}>
                  {l}
                  <input
                    type="range"
                    min={min}
                    max={max}
                    value={(form as any)[k]}
                    onChange={(e) =>
                      setForm({ ...form, [k]: Number(e.target.value) })
                    }
                  />
                  <span>{(form as any)[k]}</span>
                </label>
              ))}
              <label>
                Estimated repair cost (INR)
                <input
                  type="number"
                  min="0"
                  value={form.estimated_cost}
                  onChange={(e) =>
                    setForm({ ...form, estimated_cost: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Latitude
                <input
                  type="number"
                  value={form.latitude}
                  onChange={(e) =>
                    setForm({ ...form, latitude: e.target.value })
                  }
                  placeholder="Optional"
                />
              </label>
              <label>
                Longitude
                <input
                  type="number"
                  value={form.longitude}
                  onChange={(e) =>
                    setForm({ ...form, longitude: e.target.value })
                  }
                  placeholder="Optional"
                />
              </label>
              <label className="span-2">
                Inspector notes
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </label>
            </div>
            <p className="field-note">
              Severity is an inspector estimate. AI confidence is not damage
              severity.
            </p>
            <div className="wizard-actions">
              <button className="btn secondary" onClick={() => setStep(1)}>
                Back
              </button>
              <button
                className="btn primary"
                disabled={!form.road_name}
                onClick={() => setStep(3)}
              >
                Preview Priority
              </button>
            </div>
          </section>
        )}
        {step === 3 && (
          <section className="wizard-panel">
            <div className="panel-head">
              <div>
                <span>Step 4</span>
                <h2>Priority preview</h2>
              </div>
            </div>
            <div className="priority-preview">
              <div
                className="gauge"
                style={{ "--score": `${score * 3.6}deg` } as any}
              >
                <div>
                  <strong>{score}</strong>
                  <span>/ 100</span>
                  <b className={level.toLowerCase()}>{level}</b>
                </div>
              </div>
              <div className="factor-list">
                {[
                  ["Damage severity", (40 * form.severity) / 5],
                  ["Traffic", (30 * form.traffic) / 5],
                  ["Sensitive location", (20 * form.proximity) / 5],
                  [
                    "Pending duration",
                    (10 * Math.min(form.days_pending, 30)) / 30,
                  ],
                ].map(([n, v]: any) => (
                  <div key={n}>
                    <span>{n}</span>
                    <b>{Number(v).toFixed(1)}</b>
                    <div>
                      <i style={{ width: `${(v / 40) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <p className="field-note">
              Prototype weights: 40% severity, 30% traffic, 20% location impact
              and 10% pending duration. These are not official engineering
              standards.
            </p>
            <div className="wizard-actions">
              <button className="btn secondary" onClick={() => setStep(2)}>
                Back
              </button>
              <button className="btn primary" onClick={() => setStep(4)}>
                Review & Save
              </button>
            </div>
          </section>
        )}
        {step === 4 && (
          <section className="wizard-panel">
            <div className="panel-head">
              <div>
                <span>Step 5</span>
                <h2>Save inspection</h2>
              </div>
            </div>
            <div className="save-summary">
              <div>
                <span>Road</span>
                <b>{form.road_name}</b>
              </div>
              <div>
                <span>Damage</span>
                <b>{form.damage_type}</b>
              </div>
              <div>
                <span>Priority</span>
                <b>
                  {score} · {level}
                </b>
              </div>
              <div>
                <span>Estimated cost</span>
                <b>₹{form.estimated_cost.toLocaleString("en-IN")}</b>
              </div>
            </div>
            <div className="wizard-actions">
              <button className="btn secondary" onClick={() => setStep(3)}>
                Back
              </button>
              <button className="btn primary" onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save Inspection"} <Check size={16} />
              </button>
            </div>
          </section>
        )}
      </div>
    </Shell>
  );
}

function NewInspection() {
  return (
    <Shell title="New Inspection">
      <InspectionWorkspace />
    </Shell>
  );
}

export function LegacyPriorityQueue() {
  const [q, setQ] = useState("");
  const [damage, setDamage] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("score");
  const { data = [], isLoading } = useQuery({
    queryKey: ["queue", q, damage, status],
    queryFn: () =>
      api(
        `/api/inspections?search=${encodeURIComponent(q)}&damage_type=${encodeURIComponent(damage)}&status=${encodeURIComponent(status)}&limit=200`,
      ),
  });
  const rows = [...data].sort((a: Inspection, b: Inspection) =>
    sort === "cost"
      ? b.estimated_cost - a.estimated_cost
      : sort === "date"
        ? b.inspection_date.localeCompare(a.inspection_date)
        : b.priority_score - a.priority_score,
  );
  return (
    <Shell title="Priority Queue">
      <div className="toolbar">
        <label>
          <Search />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search road or ID"
          />
        </label>
        <select value={damage} onChange={(e) => setDamage(e.target.value)}>
          <option value="">All damage types</option>
          <option>Pothole</option>
          <option>Longitudinal Crack</option>
          <option>Transverse Crack</option>
          <option>Alligator Crack</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option>Pending</option>
          <option>In Progress</option>
          <option>Repaired</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="score">Highest priority</option>
          <option value="cost">Highest cost</option>
          <option value="date">Newest date</option>
        </select>
        <NavLink to="/inspections/new" className="btn primary">
          <Plus size={16} /> New inspection
        </NavLink>
      </div>
      {isLoading ? (
        <div className="panel skeleton tall" />
      ) : (
        <div className="panel table-panel">
          <Table rows={rows} />
        </div>
      )}
    </Shell>
  );
}

function PriorityQueue() {
  return (
    <Shell title="Priority Queue">
      <PriorityContent />
    </Shell>
  );
}

function BudgetPlanner() {
  const [budget, setBudget] = useState(500000);
  const [method, setMethod] = useState("priority");
  const [location, setLocation] = useState("");
  const [damage, setDamage] = useState("");
  const [savedPlan, setSavedPlan] = useState<{ id: string; key: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const parametersKey = JSON.stringify([budget, method, location, damage]);
  const {
    data: result,
    isFetching: generating,
    error: compareError,
    refetch: refetchPlan,
  } = useQuery({
    queryKey: ["planner-preview", budget, method, location, damage],
    queryFn: () => api("/api/planner/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ budget, method, location, damage_type: damage }),
    }),
    retry: false,
  });
  async function generate() {
    setToast("");
    const refreshed = await refetchPlan();
    setToast(refreshed.error ? refreshed.error.message : "Plan recalculated from current inputs.");
  }
  async function save() {
    if (!result || generating) return;
    setSaving(true);
    setToast("");
    try {
      const r = await api("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ budget, method, location, damage_type: damage }),
      });
      setSavedPlan({ id: r.id, key: parametersKey });
      setToast(`Plan ${r.id} saved successfully`);
    } catch (e: any) {
      setToast(e.message || "Unable to save plan");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Shell title="Budget Planner">
      {(toast || compareError) && (
        <div className="planner-toast">
          {compareError && !toast ? <AlertTriangle size={16} /> : <Check size={16} />}
          <span>{toast || compareError?.message}</span>
          <button onClick={() => setToast("")} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}
      <div className="planner-grid">
        <aside className="panel planner-controls">
          <h2>Plan parameters</h2>
          <label>
            Available budget (INR)
            <input
              type="number"
              value={budget}
              min="0"
              onChange={(e) => { setToast(""); setSavedPlan(null); setBudget(Math.max(0, Number(e.target.value))); }}
            />
          </label>
          <label>
            Planning method
            <select value={method} onChange={(e) => { setToast(""); setSavedPlan(null); setMethod(e.target.value); }}>
              <option value="priority">Priority First</option>
              <option value="optimized">Budget Optimized</option>
            </select>
          </label>
          <label>
            Location filter
            <input
              value={location}
              onChange={(e) => { setToast(""); setSavedPlan(null); setLocation(e.target.value); }}
              placeholder="Optional"
            />
          </label>
          <label>
            Damage type
            <select value={damage} onChange={(e) => { setToast(""); setSavedPlan(null); setDamage(e.target.value); }}>
              <option value="">All damage types</option>
              <option>Pothole</option>
              <option>Longitudinal Crack</option>
              <option>Transverse Crack</option>
              <option>Alligator Crack</option>
            </select>
          </label>
          <button
            className="btn primary full"
            onClick={generate}
            disabled={generating}
          >
            {generating ? "Generating plan..." : "Generate Plan"}
          </button>
          <button
            className="btn secondary full"
            disabled={!result || generating || saving}
            onClick={save}
          >
            {saving ? "Saving plan..." : "Save Plan"}
          </button>
        </aside>
        <section className="panel planner-output">
          <div className="panel-head">
            <div>
              <span>Plan output</span>
              <h2>
                {method === "priority"
                  ? "Priority-first selection"
                  : "Budget-optimized selection"}
              </h2>
            </div>
            {savedPlan && savedPlan.key === parametersKey && (
              <a
                className="btn secondary"
                href={`${API}/api/reports/plans/${savedPlan.id}/pdf`}
              >
                <Download size={16} /> Download saved plan PDF
              </a>
            )}
          </div>
          {result ? (
            <>
              <div className="budget-summary">
                {(() => {
                  const r =
                    method === "priority" ? result.priority : result.optimized;
                  return (
                    <>
                      <div>
                        <span>Selected cost</span>
                        <b>₹{r.total_cost?.toLocaleString("en-IN") || 0}</b>
                      </div>
                      <div>
                        <span>Remaining</span>
                        <b>₹{r.remaining?.toLocaleString("en-IN") || 0}</b>
                      </div>
                      <div>
                        <span>Priority score</span>
                        <b>
                          {r.total_priority ||
                            r.selected.reduce(
                              (a: number, x: any) => a + x.score,
                              0,
                            )}
                        </b>
                      </div>
                    </>
                  );
                })()}
              </div>
              <div className="budget-bar">
                <i
                  style={{
                    width: `${budget > 0 ? Math.min(100, ((method === "priority" ? result.priority.total_cost : result.optimized.total_cost) / budget) * 100) : 0}%`,
                  }}
                />
              </div>
              <h3>Selected repairs</h3>
              {(method === "priority"
                ? result.priority.selected
                : result.optimized.selected
              ).map((r: any) => (
                <div className="plan-row" key={r.id}>
                  <b>{r.id}</b>
                  <span>{r.road_name}</span>
                  <span>{r.priority_level}</span>
                  <strong>₹{r.cost.toLocaleString("en-IN")}</strong>
                </div>
              ))}
              <h3>Deferred repairs</h3>
              {(method === "priority"
                ? result.priority.deferred
                : result.optimized.deferred
              ).map((r: any) => (
                <div className="plan-row deferred" key={r.id}>
                  <b>{r.id}</b>
                  <span>{r.road_name}</span>
                  <span>{r.reason}</span>
                </div>
              ))}
            </>
          ) : (
            <div className="empty">
              <Calculator />
              <h3>Generate a maintenance plan</h3>
              <p>
                The planner will compare eligible pending repairs against the
                available budget.
              </p>
            </div>
          )}
        </section>
      </div>
    </Shell>
  );
}

function MapPage() {
  const { data: rows = [] } = useQuery({
    queryKey: ["map"],
    queryFn: () => api("/api/inspections?limit=200"),
  });
  const mapped = rows.filter(
    (r: Inspection) => r.latitude != null && r.longitude != null,
  );
  let center: any[] = [20.5937, 78.9629];
  if (mapped.length) {
    center = [Number(mapped[0].latitude), Number(mapped[0].longitude)];
  }
  const icon = (r: Inspection) =>
    L.divIcon({
      html: `<div class="map-marker ${r.priority_level.toLowerCase()}"></div>`,
      className: "map-icon",
      iconSize: [18, 18],
    });
  return (
    <Shell title="Road Map">
      <div className="panel map-panel">
        <MapContainer
          center={center as any}
          zoom={mapped.length ? 5 : 4}
          style={{ height: "100%", width: "100%" }}
        >
          <TileLayer
            attribution="&copy; OpenStreetMap"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {mapped.map((r: Inspection) => (
            <Marker
              key={r.id}
              position={[Number(r.latitude), Number(r.longitude)]}
              icon={icon(r)}
            >
              <Popup>
                <b>{r.road_name}</b>
                <br />
                {r.damage_type}
                <br />
                Score: {r.priority_score} · {r.status}
                <br />
                <NavLink to={`/inspections/${r.id}`}>View inspection</NavLink>
                {r.is_demo && (
                  <>
                    <br />
                    <small>Fictional demo record</small>
                  </>
                )}
              </Popup>
            </Marker>
          ))}
        </MapContainer>
        {!mapped.length && (
          <div className="map-empty">No records with valid coordinates</div>
        )}
      </div>
    </Shell>
  );
}

export function LegacyHistory() {
  const [q, setQ] = useState("");
  const { data = [], isLoading } = useQuery({
    queryKey: ["history", q],
    queryFn: () =>
      api(`/api/inspections?search=${encodeURIComponent(q)}&limit=200`),
  });
  return (
    <Shell title="Inspection History">
      <div className="toolbar">
        <label>
          <Search />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search road or inspection ID"
          />
        </label>
        <NavLink to="/inspections/new" className="btn primary">
          <Plus size={16} /> New inspection
        </NavLink>
      </div>
      {isLoading ? (
        <div className="panel skeleton tall" />
      ) : (
        <div className="panel table-panel">
          <Table rows={data} />
        </div>
      )}
    </Shell>
  );
}

function History() {
  return (
    <Shell title="Inspection History">
      <HistoryContent />
    </Shell>
  );
}

export function LegacyDetail() {
  const { id } = useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["detail", id],
    queryFn: () => api(`/api/inspections/${id}`),
  });
  async function setStatus(status: string) {
    await api(`/api/inspections/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    qc.invalidateQueries({ queryKey: ["detail", id] });
    qc.invalidateQueries({ queryKey: ["stats"] });
  }
  if (isLoading)
    return (
      <Shell title="Inspection">
        <div className="panel skeleton tall" />
      </Shell>
    );
  if (!data)
    return (
      <Shell title="Inspection">
        <div className="empty">Not found</div>
      </Shell>
    );
  const r = data as Inspection;
  return (
    <Shell title="Inspection Detail">
      <div className="detail-grid">
        <section className="panel detail-image">
          <img
            src={
              r.annotated_image
                ? API + r.annotated_image
                : r.original_image
                  ? API + r.original_image
                  : "https://images.unsplash.com/photo-1515443961218-a51367888e4b?w=1000"
            }
            alt="Road inspection"
          />
          <div className="detail-overlay">
            <b>{r.id}</b>
            {r.is_demo && <span className="demo-tag">DEMO RECORD</span>}
          </div>
        </section>
        <section className="panel detail-info">
          <span className="eyebrow">{r.priority_level} priority</span>
          <h2>{r.road_name}</h2>
          <p>
            {r.locality || "Location not specified"} · {r.damage_type}
          </p>
          <div className="detail-score">
            <strong>{r.priority_score}</strong>
            <span>/100</span>
          </div>
          <dl>
            <dt>Severity</dt>
            <dd>{r.severity}/5</dd>
            <dt>Traffic</dt>
            <dd>{r.traffic}/5</dd>
            <dt>Nearby impact</dt>
            <dd>{r.proximity}/5</dd>
            <dt>Repair cost</dt>
            <dd>₹{r.estimated_cost.toLocaleString("en-IN")}</dd>
            <dt>Status</dt>
            <dd>{r.status}</dd>
          </dl>
          <div className="status-actions">
            <button
              onClick={() => setStatus("Pending")}
              className={r.status === "Pending" ? "active" : ""}
            >
              Pending
            </button>
            <button
              onClick={() => setStatus("In Progress")}
              className={r.status === "In Progress" ? "active" : ""}
            >
              In Progress
            </button>
            <button
              onClick={() => setStatus("Repaired")}
              className={r.status === "Repaired" ? "active" : ""}
            >
              Repaired
            </button>
          </div>
          <div className="detail-actions">
            <a
              className="btn secondary"
              href={`${API}/api/reports/inspections/${id}/pdf`}
            >
              <Download size={16} /> Download PDF
            </a>
            <NavLink className="btn primary" to="/priority">
              Priority Queue
            </NavLink>
          </div>
        </section>
      </div>
    </Shell>
  );
}

function Detail() {
  return (
    <Shell title="Inspection Detail">
      <DetailContent />
    </Shell>
  );
}

export function LegacyReports() {
  const { data = [] } = useQuery({
    queryKey: ["reports"],
    queryFn: () => api("/api/inspections?limit=200"),
  });
  return (
    <Shell title="Reports">
      <div className="reports-grid">
        <section className="panel report-card">
          <div className="report-icon">
            <FileBarChart />
          </div>
          <h2>Inspection records</h2>
          <p>Download the complete persisted inspection history as CSV.</p>
          <a
            className="btn primary"
            href={`${API}/api/reports/inspections.csv`}
          >
            <Download size={16} /> Download CSV
          </a>
        </section>
        <section className="panel report-card">
          <div className="report-icon">
            <Calculator />
          </div>
          <h2>Budget plans</h2>
          <p>Open the planner to generate and save a detailed budget report.</p>
          <NavLink className="btn secondary" to="/planner">
            Open Planner
          </NavLink>
        </section>
      </div>
      <div className="panel table-panel">
        <div className="panel-head">
          <h2>Inspection PDF exports</h2>
        </div>
        <Table rows={data} />
      </div>
    </Shell>
  );
}

function Reports() {
  return (
    <Shell title="Reports">
      <ReportsContent />
    </Shell>
  );
}

function NotFound() {
  return (
    <div className="not-found">
      <Logo />
      <h1>Page not found</h1>
      <NavLink className="btn primary" to="/">
        Return home
      </NavLink>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <HashRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/inspections/new" element={<NewInspection />} />
          <Route path="/inspections/:id" element={<Detail />} />
          <Route path="/priority" element={<PriorityQueue />} />
          <Route path="/planner" element={<BudgetPlanner />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/history" element={<History />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </HashRouter>
    </QueryClientProvider>
  );
}
