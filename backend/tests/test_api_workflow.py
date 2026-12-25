import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import main


@pytest.fixture
def client(tmp_path, monkeypatch):
    database = tmp_path / "workflow.db"
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir()
    engine = create_engine(
        f"sqlite:///{database}", connect_args={"check_same_thread": False}
    )
    main.Base.metadata.create_all(engine)
    monkeypatch.setattr(main, "Session", sessionmaker(bind=engine, autoflush=False))
    monkeypatch.setattr(main, "UPLOADS", upload_dir)
    with TestClient(main.app) as test_client:
        yield test_client
    engine.dispose()


def road_photo():
    image = Image.new("RGB", (320, 240), "#555b56")
    output = io.BytesIO()
    image.save(output, format="JPEG")
    return output.getvalue()


def test_upload_and_save_verified_inspection(client):
    upload = client.post(
        "/api/uploads/road-photo",
        files={"file": ("road.jpg", road_photo(), "image/jpeg")},
    )
    assert upload.status_code == 200
    image_ref = upload.json()["original_image"]

    created = client.post(
        "/api/inspections",
        json={
            "road_name": "NH-48 service lane",
            "locality": "Bengaluru",
            "damage_type": "Pothole",
            "severity": 4,
            "extent_m2": 0.6,
            "traffic": 5,
            "proximity": 3,
            "days_pending": 2,
            "estimated_cost": 42000,
            "inspection_date": "2026-12-25",
            "original_image": image_ref,
            "status": "Verified",
            "detections": [
                {
                    "class_name": "Pothole",
                    "confidence": 0,
                    "bbox": {"x1": 20, "y1": 30, "x2": 100, "y2": 120},
                    "accepted": True,
                    "source": "manual",
                    "estimated_length_m": 0.8,
                    "estimated_width_m": 0.7,
                }
            ],
        },
    )
    assert created.status_code == 200
    inspection_id = created.json()["id"]
    assert created.json()["status"] == "Verified"
    assert created.json()["extent_m2"] == 0.6
    assert created.json()["priority_score"] == main.priority(4, 5, 3, 2, 0.6)["score"]

    detail = client.get(f"/api/inspections/{inspection_id}")
    assert detail.status_code == 200
    record = detail.json()
    assert record["original_image"] == image_ref
    assert record["detections"][0]["source"] == "manual"
    assert record["detections"][0]["estimated_length_m"] == 0.8
    assert record["status_history"][-1]["status"] == "Verified"


def test_required_photo_and_invalid_uploads_are_rejected(client):
    missing_photo = client.post(
        "/api/inspections",
        json={"road_name": "Test Road", "severity": 2, "traffic": 2},
    )
    assert missing_photo.status_code == 422

    invalid_photo = client.post(
        "/api/uploads/road-photo",
        files={"file": ("road.jpg", b"not an image", "image/jpeg")},
    )
    assert invalid_photo.status_code == 400


def test_manual_fallback_never_invents_detections(client, monkeypatch):
    monkeypatch.setattr(main, "load_detector", lambda: None)
    monkeypatch.setattr(main, "_DETECTOR_ERROR", "Model runtime unavailable")
    response = client.post(
        "/api/detect",
        files={"file": ("road.jpg", road_photo(), "image/jpeg")},
    )
    assert response.status_code == 200
    result = response.json()
    assert result["mode"] == "manual"
    assert result["model_available"] is False
    assert result["detections"] == []
    assert result["original_image"].startswith("/uploads/")
    assert "runtime unavailable" in result["message"].lower()


def test_status_dashboard_and_report_exports_use_saved_record(client):
    created = client.post(
        "/api/inspections",
        json={
            "road_name": "Ring Road",
            "locality": "Pune",
            "severity": 5,
            "extent_m2": 1.2,
            "traffic": 5,
            "proximity": 4,
            "days_pending": 5,
            "estimated_cost": 85000,
            "status": "Verified",
            "is_demo": True,
        },
    )
    inspection_id = created.json()["id"]
    assigned = client.patch(
        f"/api/inspections/{inspection_id}/status", json={"status": "Assigned"}
    )
    assert assigned.json()["status"] == "Assigned"
    assert client.get("/api/dashboard/stats").json()["pending"] == 1

    completed = client.patch(
        f"/api/inspections/{inspection_id}/status", json={"status": "Completed"}
    )
    assert completed.json()["status"] == "Completed"
    stats = client.get("/api/dashboard/stats").json()
    assert stats["completed"] == 1
    assert stats["pending_cost"] == 0

    pdf = client.get(f"/api/reports/inspections/{inspection_id}/pdf")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")

    csv_report = client.get("/api/reports/inspections.csv")
    assert csv_report.status_code == 200
    assert "Extent m2" in csv_report.text
    assert inspection_id in csv_report.text


def test_budget_plan_recalculates_stays_within_budget_and_exports(client):
    for road, cost, severity in [("Over budget road", 10049, 5), ("Within budget road", 9500, 4)]:
        response = client.post(
            "/api/inspections",
            json={
                "road_name": road,
                "locality": "Bengaluru",
                "severity": severity,
                "extent_m2": 0.5,
                "traffic": 4,
                "proximity": 2,
                "days_pending": 4,
                "estimated_cost": cost,
                "status": "Verified",
                "is_demo": True,
            },
        )
        assert response.status_code == 200

    comparison = client.post(
        "/api/planner/compare",
        json={"budget": 10000, "method": "optimized"},
    )
    assert comparison.status_code == 200
    optimized = comparison.json()["optimized"]
    assert optimized["total_cost"] <= 10000
    assert [item["cost"] for item in optimized["selected"]] == [9500]

    saved = client.post(
        "/api/plans", json={"budget": 10000, "method": "optimized"}
    )
    assert saved.status_code == 200
    assert saved.json()["total_cost"] <= 10000
    assert any(plan["id"] == saved.json()["id"] for plan in client.get("/api/plans").json())
    pdf = client.get(f"/api/reports/plans/{saved.json()['id']}/pdf")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")