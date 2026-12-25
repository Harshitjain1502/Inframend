from fastapi import FastAPI, UploadFile, File, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, Column, Integer, Float, String, Text, DateTime, ForeignKey, JSON, Boolean, inspect as sqlalchemy_inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker, relationship
from datetime import datetime, timezone
from typing import Optional, List, Literal
from pathlib import Path
from PIL import Image, ImageDraw
import io, os, uuid, csv, textwrap, math

ROOT = Path(__file__).resolve().parents[2]
DB_PATH = Path(os.getenv("INFRAMEND_DB_PATH", str(ROOT / "roadfix.db")))
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
UPLOADS = Path(os.getenv("INFRAMEND_UPLOAD_DIR", str(ROOT / "uploads")))
UPLOADS.mkdir(parents=True, exist_ok=True)
engine = create_engine(f"sqlite:///{DB_PATH}", connect_args={"check_same_thread": False})
Session = sessionmaker(bind=engine, autoflush=False)
Base = declarative_base()

class Inspection(Base):
    __tablename__="inspections"
    id=Column(String,primary_key=True)
    road_name=Column(String,nullable=False)
    locality=Column(String,default="")
    damage_type=Column(String,nullable=False)
    severity=Column(Integer,nullable=False)
    extent_m2=Column(Float,default=0)
    traffic=Column(Integer,nullable=False)
    proximity=Column(Integer,default=0)
    days_pending=Column(Integer,default=0)
    estimated_cost=Column(Float,default=0)
    inspection_date=Column(String,default="")
    latitude=Column(Float,nullable=True)
    longitude=Column(Float,nullable=True)
    notes=Column(Text,default="")
    original_image=Column(String,default="")
    annotated_image=Column(String,nullable=True)
    priority_score=Column(Float,default=0)
    priority_level=Column(String,default="Low")
    status=Column(String,default="Pending")
    source=Column(String,default="manual")
    is_demo=Column(Boolean,default=False)
    deleted=Column(Boolean,default=False)
    created_at=Column(DateTime,default=lambda:datetime.now(timezone.utc))
    updated_at=Column(DateTime,default=lambda:datetime.now(timezone.utc))

class Detection(Base):
    __tablename__="detections"
    id=Column(Integer,primary_key=True,autoincrement=True)
    inspection_id=Column(String,ForeignKey("inspections.id"),nullable=True)
    class_name=Column(String)
    confidence=Column(Float)
    bbox=Column(JSON)
    accepted=Column(Boolean,default=True)
    source=Column(String,default="ai")

class RepairPlan(Base):
    __tablename__="repair_plans"
    id=Column(String,primary_key=True)
    method=Column(String)
    available_budget=Column(Float)
    remaining_budget=Column(Float)
    total_cost=Column(Float)
    total_priority=Column(Float)
    location_filter=Column(String,default="")
    damage_filter=Column(String,default="")
    created_at=Column(DateTime,default=lambda:datetime.now(timezone.utc))

class PlanItem(Base):
    __tablename__="repair_plan_items"
    id=Column(Integer,primary_key=True,autoincrement=True)
    plan_id=Column(String,ForeignKey("repair_plans.id"))
    inspection_id=Column(String)
    selected=Column(Boolean)
    reason=Column(String,default="")

class StatusHistory(Base):
    __tablename__="status_history"
    id=Column(Integer,primary_key=True,autoincrement=True)
    inspection_id=Column(String,ForeignKey("inspections.id"))
    status=Column(String)
    changed_at=Column(DateTime,default=lambda:datetime.now(timezone.utc))

Base.metadata.create_all(engine)

if "extent_m2" not in {column["name"] for column in sqlalchemy_inspect(engine).get_columns("inspections")}:
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE inspections ADD COLUMN extent_m2 FLOAT DEFAULT 0"))

app=FastAPI(title="InfraMend API",version="1.1")
allowed_origins=[origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if origin.strip()]
app.add_middleware(CORSMiddleware,allow_origins=allowed_origins,allow_origin_regex=r"https://.*\.github\.io",allow_credentials=True,allow_methods=["*"],allow_headers=["*"])
app.mount("/uploads",StaticFiles(directory=str(UPLOADS)),name="uploads")

class DetectionIn(BaseModel):
    class_name:str=Field(min_length=1,max_length=80)
    confidence:float=Field(default=0,ge=0,le=1)
    bbox:dict=Field(default_factory=dict)
    accepted:bool=True
    source:Literal["ai","manual","demo"]="manual"
    estimated_length_m:float=Field(default=0,ge=0,le=1000)
    estimated_width_m:float=Field(default=0,ge=0,le=1000)

class InspectionIn(BaseModel):
    road_name:str=Field(min_length=1)
    locality:str=""
    damage_type:str=Field(default="Pothole",min_length=1,max_length=80)
    severity:int=Field(ge=1,le=5)
    extent_m2:float=Field(default=0,ge=0,le=100000)
    traffic:int=Field(ge=1,le=5)
    proximity:int=Field(ge=0,le=5)
    days_pending:int=Field(ge=0)
    estimated_cost:float=Field(ge=0)
    inspection_date:str=""
    latitude:Optional[float]=None
    longitude:Optional[float]=None
    notes:str=""
    original_image:str=""
    annotated_image:Optional[str]=None
    detections:List[DetectionIn]=Field(default_factory=list)
    is_demo:bool=False
    status:Literal["Pending","Verified","Assigned","Completed"]="Verified"

class StatusIn(BaseModel):
    status:Literal["Pending","Verified","Assigned","Completed","In Progress","Repaired"]

class PlanIn(BaseModel):
    budget:float=Field(ge=0)
    method:Literal["priority","optimized"]="priority"
    location:str=""
    damage_type:str=""

WEIGHTS={"severity":35,"extent":25,"traffic":25,"proximity":10,"pending":5}

def priority(severity,traffic,proximity,days,extent_m2=0):
    if not (1<=severity<=5 and 1<=traffic<=5 and 0<=proximity<=5 and days>=0 and extent_m2>=0): raise ValueError("Invalid priority inputs")
    contributions={"severity":35*(severity/5),"extent":25*(min(extent_m2,2)/2),"traffic":25*(traffic/5),"proximity":10*(proximity/5),"pending":5*(min(days,30)/30)}
    score=round(sum(contributions.values()),1)
    level="High" if score>=75 else "Medium" if score>=50 else "Low"
    return {"score":score,"level":level,**contributions}

_DETECTOR = None
_DETECTOR_ERROR = ""
DEFAULT_DAMAGE_TYPES=["Pothole","Longitudinal Crack","Transverse Crack","Alligator Crack","Other"]

def display_damage_type(name):
    return "Pothole" if name.strip().casefold() in {"pothole","potholes"} else name

def load_detector():
    global _DETECTOR, _DETECTOR_ERROR
    if _DETECTOR is not None:
        return _DETECTOR
    model_path=ROOT/"models"/"best.pt"
    if not model_path.is_file():
        _DETECTOR_ERROR="Model weights are not present. Use manual review."
        return None
    try:
        from ultralytics import YOLO
        _DETECTOR=YOLO(str(model_path))
        _DETECTOR_ERROR=""
        return _DETECTOR
    except Exception as exc:
        _DETECTOR_ERROR=f"Model could not be loaded: {exc}"
        return None

def model_status():
    model_path=ROOT/"models"/"best.pt"
    detector=load_detector()
    ready=detector is not None
    return {
        "ready":ready,
        "weights_found":model_path.is_file(),
        "available":ready,
        "mode":"model" if ready else "manual",
        "path":"models/best.pt",
        "message":"Model loaded; detections must still be inspector-verified." if ready else (_DETECTOR_ERROR or "Model unavailable. Use manual review or Demo Mode."),
        "classes":[display_damage_type(name) for name in (detector.names.values() if ready else DEFAULT_DAMAGE_TYPES)],
    }

@app.get("/api/health")
def health():
    model_path=ROOT/"models"/"best.pt"
    return {"status":"ok","weights_found":model_path.is_file(),"model_ready":_DETECTOR is not None}

@app.get("/api/model/status")
def get_model_status():
    return model_status()

def decode_road_image(filename,data):
    if not filename or Path(filename).suffix.lower() not in {".jpg",".jpeg",".png"}:
        raise HTTPException(400,"Upload a JPG, JPEG or PNG image")
    if len(data)>10*1024*1024:
        raise HTTPException(413,"Image exceeds 10 MB")
    try:
        image=Image.open(io.BytesIO(data))
        image.verify()
        image=Image.open(io.BytesIO(data)).convert("RGB")
    except Exception:
        raise HTTPException(400,"Invalid image file")
    if image.width<32 or image.height<32:
        raise HTTPException(400,"Image must be at least 32 by 32 pixels")
    return image

def store_road_image(image):
    name=f"{uuid.uuid4().hex}.jpg"
    image.save(UPLOADS/name,format="JPEG",quality=94,optimize=True)
    return f"/uploads/{name}"

@app.post("/api/uploads/road-photo")
async def upload_road_photo(file:UploadFile=File(...)):
    data=await file.read()
    image=decode_road_image(file.filename,data)
    return {"original_image":store_road_image(image),"width":image.width,"height":image.height}

@app.post("/api/detect")
async def detect(file:UploadFile=File(...), confidence:float=Query(0.25,ge=0.05,le=0.95)):
    data=await file.read()
    image=decode_road_image(file.filename,data)
    original_path=store_road_image(image)
    detector=load_detector()
    if detector is None:
        return {"original_image":original_path,"annotated_image":None,"detections":[],"model_available":False,"mode":"manual","message":_DETECTOR_ERROR or "Model unavailable. Add findings manually; no detections were generated.","width":image.width,"height":image.height}
    try:
        results=detector.predict(source=str(UPLOADS/Path(original_path).name),conf=confidence,verbose=False)[0]
        draw=ImageDraw.Draw(image)
        names={int(k):str(v) for k,v in results.names.items()}
        detections=[]
        for box in results.boxes:
            x1,y1,x2,y2=box.xyxy[0].tolist()
            class_id=int(box.cls[0])
            score=float(box.conf[0])
            class_name=display_damage_type(names.get(class_id,f"Class {class_id}"))
            detections.append({"class_name":class_name,"confidence":round(score,3),"bbox":{"x1":round(x1,1),"y1":round(y1,1),"x2":round(x2,1),"y2":round(y2,1)},"accepted":True,"source":"ai","estimated_length_m":0,"estimated_width_m":0})
            draw.rectangle((x1,y1,x2,y2),outline="#2f8d5c",width=max(2,image.width//400))
            draw.text((x1+4,y1+4),class_name,fill="#2f8d5c")
        annotated_path=None
        if detections:
            annotated_path=store_road_image(image)
        return {"original_image":original_path,"annotated_image":annotated_path,"detections":detections,"model_available":True,"mode":"model","message":"No damage detected. Inspect the image and add findings manually if needed." if not detections else f"{len(detections)} candidate finding(s). Review each before saving.","width":image.width,"height":image.height}
    except Exception as exc:
        raise HTTPException(503,f"Model inference failed. The uploaded photo is saved; use manual review. Detail: {exc}") from exc

STATUS_ALIASES={"In Progress":"Assigned","Repaired":"Completed"}

def current_status(value):
    return STATUS_ALIASES.get(value,value)

def inspection_data(record):
    result={column.name:getattr(record,column.name) for column in Inspection.__table__.columns}
    result["status"]=current_status(result["status"])
    return result

@app.post("/api/inspections")
def create_inspection(payload:InspectionIn):
    road_name=payload.road_name.strip()
    if not road_name: raise HTTPException(422,"Road name is required")
    if not payload.original_image and not payload.is_demo: raise HTTPException(422,"Upload and save a road photo before creating the inspection")
    if payload.original_image and not (UPLOADS/Path(payload.original_image).name).is_file(): raise HTTPException(422,"The referenced road photo is not present in storage. Upload it again before saving.")
    if payload.latitude is not None and not (-90<=payload.latitude<=90): raise HTTPException(422,"Latitude must be between -90 and 90")
    if payload.longitude is not None and not (-180<=payload.longitude<=180): raise HTTPException(422,"Longitude must be between -180 and 180")
    p=priority(payload.severity,payload.traffic,payload.proximity,payload.days_pending,payload.extent_m2)
    db=Session(); iid=f"IM-{datetime.now().strftime('%y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    obj=Inspection(id=iid,road_name=road_name,locality=payload.locality.strip(),damage_type=payload.damage_type,severity=payload.severity,extent_m2=payload.extent_m2,traffic=payload.traffic,proximity=payload.proximity,days_pending=payload.days_pending,estimated_cost=payload.estimated_cost,inspection_date=payload.inspection_date or datetime.now().strftime("%Y-%m-%d"),latitude=payload.latitude,longitude=payload.longitude,notes=payload.notes,original_image=payload.original_image,annotated_image=payload.annotated_image,priority_score=p["score"],priority_level=p["level"],status=payload.status,source="verified_ai" if any(d.source=="ai" and d.accepted for d in payload.detections) else ("demo" if payload.is_demo else "manual"),is_demo=payload.is_demo)
    db.add(obj); db.add(StatusHistory(inspection_id=iid,status=payload.status))
    for finding in payload.detections:
        bbox=dict(finding.bbox)
        bbox["estimated_length_m"]=finding.estimated_length_m
        bbox["estimated_width_m"]=finding.estimated_width_m
        db.add(Detection(inspection_id=iid,class_name=finding.class_name,confidence=finding.confidence,bbox=bbox,accepted=finding.accepted,source=finding.source))
    db.commit(); db.refresh(obj); result=inspection_data(obj); db.close(); return result

@app.get("/api/inspections")
def list_inspections(search:str="",damage_type:str="",priority_level:str="",status:str="",include_demo:bool=True,limit:int=200):
    db=Session(); q=db.query(Inspection).filter(Inspection.deleted==False)
    if search: q=q.filter((Inspection.road_name.ilike(f"%{search}%"))|(Inspection.id.ilike(f"%{search}%")))
    if damage_type: q=q.filter(Inspection.damage_type==damage_type)
    if priority_level: q=q.filter(Inspection.priority_level==priority_level)
    if status=="Assigned": q=q.filter(Inspection.status.in_(["Assigned","In Progress"]))
    elif status=="Completed": q=q.filter(Inspection.status.in_(["Completed","Repaired"]))
    elif status: q=q.filter(Inspection.status==status)
    if not include_demo: q=q.filter(Inspection.is_demo==False)
    rows=q.order_by(Inspection.priority_score.desc(),Inspection.created_at.desc()).limit(min(max(limit,1),500)).all(); result=[inspection_data(r) for r in rows]; db.close(); return result

@app.get("/api/inspections/{iid}")
def get_inspection(iid:str):
    db=Session(); r=db.query(Inspection).filter(Inspection.id==iid,Inspection.deleted==False).first()
    if not r: db.close(); raise HTTPException(404,"Inspection not found")
    result=inspection_data(r); result["detections"]=[{"id":d.id,"class_name":d.class_name,"confidence":d.confidence,"bbox":d.bbox,"accepted":d.accepted,"source":d.source,"estimated_length_m":d.bbox.get("estimated_length_m",0),"estimated_width_m":d.bbox.get("estimated_width_m",0)} for d in db.query(Detection).filter(Detection.inspection_id==iid).all()]; result["status_history"]=[{"status":current_status(h.status),"changed_at":h.changed_at.isoformat()} for h in db.query(StatusHistory).filter(StatusHistory.inspection_id==iid).order_by(StatusHistory.changed_at).all()]; db.close(); return result

@app.put("/api/inspections/{iid}")
def update_inspection(iid:str,payload:InspectionIn):
    db=Session(); r=db.query(Inspection).filter(Inspection.id==iid).first()
    if not r: db.close(); raise HTTPException(404,"Inspection not found")
    p=priority(payload.severity,payload.traffic,payload.proximity,payload.days_pending,payload.extent_m2)
    for k,v in payload.model_dump(exclude={"detections","is_demo","original_image","annotated_image","status"}).items(): setattr(r,k,v)
    r.original_image=payload.original_image or r.original_image; r.annotated_image=payload.annotated_image or r.annotated_image; r.priority_score=p["score"]; r.priority_level=p["level"]; r.updated_at=datetime.now(timezone.utc)
    if payload.detections:
        db.query(Detection).filter(Detection.inspection_id==iid).delete()
        for finding in payload.detections:
            bbox=dict(finding.bbox); bbox["estimated_length_m"]=finding.estimated_length_m; bbox["estimated_width_m"]=finding.estimated_width_m
            db.add(Detection(inspection_id=iid,class_name=finding.class_name,confidence=finding.confidence,bbox=bbox,accepted=finding.accepted,source=finding.source))
    db.commit(); db.refresh(r); data=inspection_data(r); db.close(); return data

@app.patch("/api/inspections/{iid}/status")
def status_update(iid:str,payload:StatusIn):
    normalized=current_status(payload.status)
    db=Session(); r=db.query(Inspection).filter(Inspection.id==iid).first()
    if not r: db.close(); raise HTTPException(404,"Inspection not found")
    r.status=normalized; r.updated_at=datetime.now(timezone.utc); db.add(StatusHistory(inspection_id=iid,status=normalized)); db.commit(); db.close(); return {"id":iid,"status":normalized}

@app.delete("/api/inspections/{iid}")
def archive_inspection(iid:str):
    db=Session(); r=db.query(Inspection).filter(Inspection.id==iid).first()
    if not r: db.close(); raise HTTPException(404,"Inspection not found")
    r.deleted=True; db.commit(); db.close(); return {"ok":True}

@app.get("/api/dashboard/stats")
def dashboard_stats():
    db=Session(); rs=db.query(Inspection).filter(Inspection.deleted==False).all(); total=len(rs)
    completed=sum(current_status(r.status)=="Completed" for r in rs)
    stats={"total":total,"pending":sum(current_status(r.status) in {"Pending","Verified","Assigned"} for r in rs),"high":sum(r.priority_level=="High" for r in rs),"high_priority":sum(r.priority_level=="High" for r in rs),"completed":completed,"pending_cost":sum(r.estimated_cost for r in rs if current_status(r.status)!="Completed"),"estimated_expenditure":sum(r.estimated_cost for r in rs)}
    db.close(); return stats

@app.post("/api/planner/compare")
def plan_compare(payload:PlanIn):
    db=Session(); q=db.query(Inspection).filter(Inspection.deleted==False,Inspection.status.notin_(["Repaired","Completed"]),Inspection.estimated_cost>=0)
    if payload.location: q=q.filter(Inspection.locality.ilike(f"%{payload.location}%")|Inspection.road_name.ilike(f"%{payload.location}%"))
    if payload.damage_type: q=q.filter(Inspection.damage_type==payload.damage_type)
    rows=q.all(); db.close(); records=[{"id":r.id,"road_name":r.road_name,"damage_type":r.damage_type,"cost":int(r.estimated_cost),"score":r.priority_score,"priority_level":r.priority_level} for r in rows if r.estimated_cost>=0]
    return {"priority":{"budget":payload.budget,"selected":priority_plan(records,payload.budget)[0],"deferred":priority_plan(records,payload.budget)[1],"remaining":priority_plan(records,payload.budget)[2],"total_cost":priority_plan(records,payload.budget)[3]},"optimized":knapsack(records,payload.budget)}

def priority_plan(records,budget):
    remaining=int(budget); selected=[]; deferred=[]
    for r in sorted(records,key=lambda x:(-x["score"],-x["cost"],x["id"])):
        cost=int(r["cost"])
        if cost<=0: selected.append(r); continue
        if cost<=remaining: selected.append(r); remaining-=cost
        else: deferred.append({**r,"reason":"Insufficient remaining budget" if remaining>0 else "Zero remaining budget"})
    total=sum(int(r["cost"]) for r in selected)
    return selected,deferred,budget-total,total

def knapsack(records,budget):
    scale=100
    cap=max(0,int(round(float(budget)/scale)))
    dp=[(-1.0,[]) for _ in range(cap+1)]
    dp[0]=(0.0,[])
    for i,r in enumerate(records):
        actual_cost=max(int(r["cost"]),0)
        cost=max(0,int(math.ceil(actual_cost/scale)))
        for c in range(cap,cost-1,-1):
            prev=dp[c-cost]
            if prev[0]>=0:
                candidate=(prev[0]+float(r["score"]),prev[1]+[i])
                current=dp[c]
                if candidate[0]>current[0]+1e-9:
                    dp[c]=candidate
                elif abs(candidate[0]-current[0])<1e-9:
                    candidate_total=sum(int(records[j]["cost"]) for j in candidate[1])
                    current_total=sum(int(records[j]["cost"]) for j in current[1])
                    if candidate_total<current_total:
                        dp[c]=candidate
    best=max(dp,key=lambda item:item[0])
    best_ids=best[1]
    selected=[records[i] for i in best_ids]
    ids={r["id"] for r in selected}
    deferred=[{**r,"reason":"Excluded by optimized score/cost trade-off"} for r in records if r["id"] not in ids]
    total=sum(int(r["cost"]) for r in selected)
    remaining=max(0.0,float(budget)-total)
    return {"budget":budget,"selected":selected,"deferred":deferred,"remaining":remaining,"total_cost":total,"total_priority":round(sum(r["score"] for r in selected),1)}

@app.post("/api/plans")
def save_plan(payload:PlanIn):
    compared=plan_compare(payload); result=compared["priority"] if payload.method=="priority" else compared["optimized"]
    db=Session(); pid=f"PLAN-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    plan=RepairPlan(id=pid,method=payload.method,available_budget=payload.budget,remaining_budget=result["remaining"],total_cost=result["total_cost"] if "total_cost" in result else sum(r["cost"] for r in result["selected"]),total_priority=sum(r["score"] for r in result["selected"]),location_filter=payload.location,damage_filter=payload.damage_type)
    db.add(plan)
    for r in result["selected"]: db.add(PlanItem(plan_id=pid,inspection_id=r["id"],selected=True,reason="Selected"))
    for r in result.get("deferred",[]): db.add(PlanItem(plan_id=pid,inspection_id=r["id"],selected=False,reason=r.get("reason","Deferred")))
    db.commit(); db.close(); return {"id":pid,**result}

@app.get("/api/plans")
def list_plans():
    db=Session(); rows=[r.__dict__.copy() for r in db.query(RepairPlan).order_by(RepairPlan.created_at.desc()).all()]; db.close(); return rows

@app.get("/api/reports/inspections/{iid}/pdf")
def inspection_pdf(iid:str):
    db=Session(); r=db.query(Inspection).filter(Inspection.id==iid).first()
    if not r: raise HTTPException(404,"Inspection not found")
    from reportlab.pdfgen import canvas
    path=UPLOADS/f"{iid}.pdf"; c=canvas.Canvas(str(path)); c.setTitle(f"InfraMend Inspection {iid}")
    c.setFont("Helvetica-Bold",17); c.drawString(42,800,"InfraMend | Road inspection report")
    c.setFont("Helvetica",10); y=772
    details=[("Inspection",iid),("Road / area",f"{r.road_name} · {r.locality or 'Location not specified'}"),("Inspection date",r.inspection_date),("Status",current_status(r.status)),("Priority",f"{r.priority_score:.1f} / 100 · {r.priority_level}"),("Score factors",f"Severity {r.severity}/5 · Extent {r.extent_m2:.2f} m² · Traffic {r.traffic}/5 · Location impact {r.proximity}/5 · Pending {r.days_pending} days"),("Estimated repair",f"INR {r.estimated_cost:,.0f}")]
    for label,value in details:
        c.setFont("Helvetica-Bold",9); c.drawString(42,y,f"{label}:")
        c.setFont("Helvetica",9); c.drawString(145,y,str(value)[:100]); y-=18
    if r.original_image:
        photo=UPLOADS/Path(r.original_image).name
        if photo.is_file():
            from reportlab.lib.utils import ImageReader
            c.setFont("Helvetica-Bold",11); c.drawString(42,y-2,"Inspection photo")
            c.drawImage(ImageReader(str(photo)),42,y-220,width=510,height=205,preserveAspectRatio=True,anchor="c",mask="auto")
            y-=238
    findings=db.query(Detection).filter(Detection.inspection_id==iid).all()
    c.setFont("Helvetica-Bold",11); c.drawString(42,y,"Verified findings"); y-=18
    c.setFont("Helvetica",9)
    if findings:
        for finding in findings:
            bbox=finding.bbox or {}
            size=f" · {bbox.get('estimated_length_m',0):.2f} m × {bbox.get('estimated_width_m',0):.2f} m" if bbox.get("estimated_length_m") or bbox.get("estimated_width_m") else ""
            status="Accepted" if finding.accepted else "Rejected"
            c.drawString(50,y,f"• {finding.class_name}{size} · {status} · {finding.source.title()} review"); y-=15
            if y<80: c.showPage(); y=790; c.setFont("Helvetica",9)
    else:
        c.drawString(50,y,"No damage findings recorded."); y-=15
    c.setFont("Helvetica-Bold",10); c.drawString(42,y-4,"Inspector notes")
    c.setFont("Helvetica",9); y-=22
    for line in textwrap.wrap(r.notes or "No notes recorded.",width=105):
        if y<55: c.showPage(); y=790; c.setFont("Helvetica",9)
        c.drawString(42,y,line); y-=13
    c.save(); db.close(); return FileResponse(path,filename=f"{iid}.pdf",media_type="application/pdf")

@app.get("/api/reports/plans/{pid}/pdf")
def plan_pdf(pid:str):
    db=Session(); p=db.query(RepairPlan).filter(RepairPlan.id==pid).first(); items=db.query(PlanItem).filter(PlanItem.plan_id==pid).all() if p else []
    if not p: raise HTTPException(404,"Plan not found")
    from reportlab.pdfgen import canvas
    path=UPLOADS/f"{pid}.pdf"; c=canvas.Canvas(str(path)); c.drawString(50,800,"RoadFix — Budget Plan"); c.drawString(50,770,f"Plan: {pid}"); c.drawString(50,745,f"Method: {p.method}"); c.drawString(50,720,f"Available budget: INR {p.available_budget:,.0f}"); c.drawString(50,695,f"Total cost: INR {p.total_cost:,.0f}"); c.drawString(50,670,f"Remaining: INR {p.remaining_budget:,.0f}"); y=640
    for item in items: c.drawString(50,y,f"{item.inspection_id} — {'Selected' if item.selected else 'Deferred'} — {item.reason}"); y-=22
    c.save(); db.close(); return FileResponse(path,filename=f"{pid}.pdf",media_type="application/pdf")

@app.get("/api/reports/inspections.csv")
def inspections_csv():
    db=Session(); rows=db.query(Inspection).filter(Inspection.deleted==False).all(); path=UPLOADS/"inspections.csv"
    with open(path,"w",newline="",encoding="utf-8") as f:
        w=csv.writer(f); w.writerow(["ID","Road","Locality","Inspection date","Damage","Severity","Extent m2","Traffic","Location impact","Days pending","Priority score","Priority level","Estimated INR","Status","Photo","Notes","Source"])
        for r in rows: w.writerow([r.id,r.road_name,r.locality,r.inspection_date,r.damage_type,r.severity,r.extent_m2,r.traffic,r.proximity,r.days_pending,r.priority_score,r.priority_level,r.estimated_cost,current_status(r.status),r.original_image,r.notes,"Demo" if r.is_demo else r.source])
    db.close(); return FileResponse(path,filename="inframend-inspections.csv",media_type="text/csv")
