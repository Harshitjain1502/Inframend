from fastapi import FastAPI, UploadFile, File, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, Column, Integer, Float, String, Text, DateTime, ForeignKey, JSON, Boolean
from sqlalchemy.orm import declarative_base, sessionmaker, relationship
from datetime import datetime, timezone
from typing import Optional, List
from pathlib import Path
from PIL import Image, ImageDraw
import io, os, uuid, shutil, csv

ROOT = Path(__file__).resolve().parents[2]
UPLOADS = ROOT / "uploads"
UPLOADS.mkdir(exist_ok=True)
DB_PATH = ROOT / "roadfix.db"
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

app=FastAPI(title="RoadFix API",version="1.0")
app.add_middleware(CORSMiddleware,allow_origins=["http://localhost:5173","http://127.0.0.1:5173"],allow_origin_regex=r"https://.*\.github\.io",allow_credentials=True,allow_methods=["*"],allow_headers=["*"])
app.mount("/uploads",StaticFiles(directory=str(UPLOADS)),name="uploads")

class InspectionIn(BaseModel):
    road_name:str=Field(min_length=1)
    locality:str=""
    damage_type:str="Pothole"
    severity:int=Field(ge=1,le=5)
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
    detections:List[dict]=[]
    is_demo:bool=False

class StatusIn(BaseModel):
    status:str

class PlanIn(BaseModel):
    budget:float=Field(ge=0)
    method:str="priority"
    location:str=""
    damage_type:str=""

WEIGHTS={"severity":40,"traffic":30,"proximity":20,"pending":10}

def priority(severity,traffic,proximity,days):
    if not (1<=severity<=5 and 1<=traffic<=5 and 0<=proximity<=5 and days>=0): raise ValueError("Invalid priority inputs")
    contributions={"severity":40*(severity/5),"traffic":30*(traffic/5),"proximity":20*(proximity/5),"pending":10*(min(days,30)/30)}
    score=round(sum(contributions.values()),1)
    level="High" if score>=75 else "Medium" if score>=50 else "Low"
    return {"score":score,"level":level,**contributions}

@app.get("/api/health")
def health(): return {"status":"ok","model_available":(ROOT/"models"/"best.pt").exists()}

@app.get("/api/model/status")
def model_status():
    exists=(ROOT/"models"/"best.pt").exists()
    return {"available":exists,"path":"models/best.pt","classes":["Longitudinal Crack","Transverse Crack","Alligator Crack","Pothole"]}

@app.post("/api/detect")
async def detect(file:UploadFile=File(...), confidence:float=Query(0.25,ge=0.05,le=0.95)):
    if not file.filename or Path(file.filename).suffix.lower() not in {".jpg",".jpeg",".png"}: raise HTTPException(400,"Upload a JPG, JPEG or PNG image")
    data=await file.read()
    if len(data)>10*1024*1024: raise HTTPException(400,"Image exceeds 10 MB")
    try:
        image=Image.open(io.BytesIO(data)).convert("RGB")
    except Exception: raise HTTPException(400,"Invalid image file")
    original_name=f"{uuid.uuid4().hex}.jpg"; original=UPLOADS/original_name
    image.save(original,quality=92)
    model_path=ROOT/"models"/"best.pt"
    detections=[]; annotated_name=None
    if model_path.exists():
        try:
            from ultralytics import YOLO
            model=YOLO(str(model_path)); results=model.predict(source=str(original),conf=confidence,verbose=False)[0]
            draw=ImageDraw.Draw(image)
            names={int(k):str(v) for k,v in results.names.items()}
            for box in results.boxes:
                x1,y1,x2,y2=box.xyxy[0].tolist(); cls=int(box.cls[0]); conf=float(box.conf[0])
                detections.append({"class_name":names.get(cls,f"Class {cls}"),"confidence":round(conf,3),"bbox":{"x1":round(x1,1),"y1":round(y1,1),"x2":round(x2,1),"y2":round(y2,1)},"accepted":True,"source":"ai"})
                draw.rectangle((x1,y1,x2,y2),outline="#24D3C5",width=4)
                draw.text((x1+4,y1+4),names.get(cls,"Damage"),fill="#24D3C5")
            annotated_name=f"annotated_{uuid.uuid4().hex}.jpg"; image.save(UPLOADS/annotated_name,quality=92)
        except Exception as exc: raise HTTPException(503,f"Model inference failed: {exc}")
    return {"original_image":f"/uploads/{original_name}","annotated_image":f"/uploads/{annotated_name}" if annotated_name else None,"detections":detections,"model_available":model_path.exists(),"model_id":"YOLOv8_Small_RDD","message":"No model weights configured" if not model_path.exists() else ("No damage detected" if not detections else f"Detected {len(detections)} region(s)")}

@app.post("/api/inspections")
def create_inspection(payload:InspectionIn):
    if payload.latitude is not None and not (-90<=payload.latitude<=90): raise HTTPException(422,"Latitude must be between -90 and 90")
    if payload.longitude is not None and not (-180<=payload.longitude<=180): raise HTTPException(422,"Longitude must be between -180 and 180")
    p=priority(payload.severity,payload.traffic,payload.proximity,payload.days_pending)
    db=Session(); iid=f"RF-{datetime.now().strftime('%y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    obj=Inspection(id=iid,road_name=payload.road_name,locality=payload.locality,damage_type=payload.damage_type,severity=payload.severity,traffic=payload.traffic,proximity=payload.proximity,days_pending=payload.days_pending,estimated_cost=payload.estimated_cost,inspection_date=payload.inspection_date or datetime.now().strftime("%Y-%m-%d"),latitude=payload.latitude,longitude=payload.longitude,notes=payload.notes,original_image=payload.original_image,annotated_image=payload.annotated_image,priority_score=p["score"],priority_level=p["level"],source="ai_verified" if payload.detections else "manual",is_demo=payload.is_demo)
    db.add(obj); db.add(StatusHistory(inspection_id=iid,status="Pending"))
    for d in payload.detections:
        db.add(Detection(inspection_id=iid,class_name=d.get("class_name","Pothole"),confidence=float(d.get("confidence",0)),bbox=d.get("bbox",{}),accepted=d.get("accepted",True),source=d.get("source","ai")))
    db.commit(); db.refresh(obj); data=obj.__dict__.copy(); db.close(); return data

@app.get("/api/inspections")
def list_inspections(search:str="",damage_type:str="",priority_level:str="",status:str="",include_demo:bool=True,limit:int=200):
    db=Session(); q=db.query(Inspection).filter(Inspection.deleted==False)
    if search: q=q.filter((Inspection.road_name.ilike(f"%{search}%"))|(Inspection.id.ilike(f"%{search}%")))
    if damage_type: q=q.filter(Inspection.damage_type==damage_type)
    if priority_level: q=q.filter(Inspection.priority_level==priority_level)
    if status: q=q.filter(Inspection.status==status)
    if not include_demo: q=q.filter(Inspection.is_demo==False)
    rows=q.order_by(Inspection.priority_score.desc(),Inspection.created_at.desc()).limit(limit).all(); result=[r.__dict__.copy() for r in rows]; db.close(); return result

@app.get("/api/inspections/{iid}")
def get_inspection(iid:str):
    db=Session(); r=db.query(Inspection).filter(Inspection.id==iid,Inspection.deleted==False).first()
    if not r: db.close(); raise HTTPException(404,"Inspection not found")
    result=r.__dict__.copy(); result["detections"]=[{"id":d.id,"class_name":d.class_name,"confidence":d.confidence,"bbox":d.bbox,"accepted":d.accepted,"source":d.source} for d in db.query(Detection).filter(Detection.inspection_id==iid).all()]; result["status_history"]=[{"status":h.status,"changed_at":h.changed_at.isoformat()} for h in db.query(StatusHistory).filter(StatusHistory.inspection_id==iid).order_by(StatusHistory.changed_at).all()]; db.close(); return result

@app.put("/api/inspections/{iid}")
def update_inspection(iid:str,payload:InspectionIn):
    db=Session(); r=db.query(Inspection).filter(Inspection.id==iid).first()
    if not r: db.close(); raise HTTPException(404,"Inspection not found")
    p=priority(payload.severity,payload.traffic,payload.proximity,payload.days_pending)
    for k,v in payload.dict(exclude={"detections","is_demo","original_image","annotated_image"}).items(): setattr(r,k,v)
    r.original_image=payload.original_image or r.original_image; r.annotated_image=payload.annotated_image or r.annotated_image; r.priority_score=p["score"]; r.priority_level=p["level"]; r.updated_at=datetime.now(timezone.utc); db.commit(); db.refresh(r); data=r.__dict__.copy(); db.close(); return data

@app.patch("/api/inspections/{iid}/status")
def status_update(iid:str,payload:StatusIn):
    if payload.status not in {"Pending","In Progress","Repaired"}: raise HTTPException(422,"Invalid status")
    db=Session(); r=db.query(Inspection).filter(Inspection.id==iid).first()
    if not r: db.close(); raise HTTPException(404,"Inspection not found")
    r.status=payload.status; r.updated_at=datetime.now(timezone.utc); db.add(StatusHistory(inspection_id=iid,status=payload.status)); db.commit(); db.close(); return {"id":iid,"status":payload.status}

@app.delete("/api/inspections/{iid}")
def archive_inspection(iid:str):
    db=Session(); r=db.query(Inspection).filter(Inspection.id==iid).first()
    if not r: db.close(); raise HTTPException(404,"Inspection not found")
    r.deleted=True; db.commit(); db.close(); return {"ok":True}

@app.get("/api/dashboard/stats")
def dashboard_stats():
    db=Session(); rs=db.query(Inspection).filter(Inspection.deleted==False).all(); total=len(rs)
    stats={"total":total,"pending":sum(r.status=="Pending" for r in rs),"high":sum(r.priority_level=="High" for r in rs),"completed":sum(r.status=="Repaired" for r in rs),"pending_cost":sum(r.estimated_cost for r in rs if r.status!="Repaired")}
    db.close(); return stats

@app.post("/api/planner/compare")
def plan_compare(payload:PlanIn):
    db=Session(); q=db.query(Inspection).filter(Inspection.deleted==False,Inspection.status!="Repaired",Inspection.estimated_cost>=0)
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
        cost=max(0,int(round(actual_cost/scale)))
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
    path=UPLOADS/f"{iid}.pdf"; c=canvas.Canvas(str(path)); c.setTitle(f"RoadFix Inspection {iid}"); c.drawString(50,800,"RoadFix — Road Intelligence & Maintenance Planner"); y=760
    for label,value in [("Inspection ID",iid),("Road",r.road_name),("Damage",r.damage_type),("Date",r.inspection_date),("Severity",r.severity),("Traffic",r.traffic),("Proximity",r.proximity),("Priority",f"{r.priority_score} ({r.priority_level})"),("Repair cost",f"INR {r.estimated_cost:,.0f}"),("Status",r.status),("Notes",r.notes[:180])]: c.drawString(50,y,f"{label}: {value}"); y-=25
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
        w=csv.writer(f); w.writerow(["ID","Road","Locality","Damage","Severity","Traffic","Priority","Cost","Status","Source"])
        for r in rows: w.writerow([r.id,r.road_name,r.locality,r.damage_type,r.severity,r.traffic,r.priority_score,r.estimated_cost,r.status,"Demo" if r.is_demo else r.source])
    db.close(); return FileResponse(path,filename="roadfix-inspections.csv",media_type="text/csv")
