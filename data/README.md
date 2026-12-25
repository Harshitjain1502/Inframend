# Dataset and Training

The reference repository expects the RDD2022/CRDDC2022 dataset. Dataset sources and licenses must be reviewed before redistribution or publication.

Expected YOLO structure:

```
data/dataset/images/train
data/dataset/images/val
data/dataset/labels/train
data/dataset/labels/val
data/dataset/rdd.yaml
```

The data YAML should map class IDs:

- 0: Pothole
- 1: Longitudinal Crack
- 2: Transverse Crack
- 3: Alligator Crack

Example training command:

```powershell
cd backend
.\.venv\Scripts\python.exe -m ultralytics.cfg train model=yolov8s.pt data=..\data\dataset\rdd.yaml epochs=100 imgsz=640
```

Copy the best trained weight to `models/best.pt`. The application reads class names from the model metadata rather than assuming fixed class IDs.
