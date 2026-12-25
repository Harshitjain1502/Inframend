import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from app.main import Session, Inspection, StatusHistory, priority

records=[
("NH-48","Pothole",5,5,5,12,180000,12.9716,77.5946,"Pending","Bengaluru"),
("MG Road","Alligator Crack",4,4,3,8,95000,12.9756,77.6068,"In Progress","Bengaluru"),
("Outer Ring Road","Longitudinal Crack",3,5,2,20,125000,12.9279,77.6271,"Pending","Bengaluru"),
("Lake View Street","Transverse Crack",2,2,1,5,42000,12.8890,77.6420,"Repaired","Bengaluru"),
("Airport Road","Pothole",4,5,4,15,220000,13.1986,77.7066,"Pending","Bengaluru"),
("Central Avenue","Alligator Crack",3,3,2,10,78000,28.6139,77.2090,"In Progress","New Delhi"),
("Station Road","Transverse Crack",2,4,3,6,55000,19.0760,72.8777,"Pending","Mumbai"),
("Market Street","Pothole",5,3,5,18,145000,18.5204,73.8567,"Pending","Pune"),
("University Road","Longitudinal Crack",3,4,4,9,68000,17.3850,78.4867,"Pending","Hyderabad"),
("Coastal Highway","Pothole",4,5,2,22,260000,15.2993,74.1240,"Pending","Goa"),
]
db=Session()
for i,(road,damage,severity,traffic,prox,days,cost,lat,lon,status,locality) in enumerate(records,1):
    iid=f"DEMO-{i:03d}"
    if db.query(Inspection).filter(Inspection.id==iid).first(): continue
    extent=round(0.15*severity,2)
    score_result=priority(severity,traffic,prox,days,extent)
    normalized_status={"In Progress":"Assigned","Repaired":"Completed"}.get(status,status)
    db.add(Inspection(id=iid,road_name=road,locality=locality,damage_type=damage,severity=severity,extent_m2=extent,traffic=traffic,proximity=prox,days_pending=days,estimated_cost=cost,inspection_date="2026-12-20",latitude=lat,longitude=lon,notes="Fictional demo record for project demonstration. No inspection photo is attached to this sample.",original_image="",priority_score=score_result["score"],priority_level=score_result["level"],status=normalized_status,source="demo",is_demo=True))
    db.add(StatusHistory(inspection_id=iid,status=normalized_status))
db.commit(); db.close(); print("Seeded 10 fictional InfraMend demo records")
