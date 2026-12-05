import base64
import io
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from PIL import Image
from ultralytics import YOLO

app = FastAPI(title="CivicPulse Distributed YOLO11s Inference Service", version="1.0.0")

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
PRIMARY_PATH = os.environ.get("YOLO_MODEL_PATH", str(MODELS_DIR / "civic_10cls_best.pt"))
SECONDARY_PATH = os.environ.get("YOLO_MERGED_MODEL_PATH", str(MODELS_DIR / "civic_merged_best.pt"))

LOADED_MODELS = []
if os.path.exists(PRIMARY_PATH):
    LOADED_MODELS.append(("civic_10cls_best.pt", YOLO(PRIMARY_PATH)))
if os.path.exists(SECONDARY_PATH):
    LOADED_MODELS.append(("civic_merged_best.pt", YOLO(SECONDARY_PATH)))


class DetectRequest(BaseModel):
    imageBase64: str
    conf: float = 0.45


def extract_detections(model, results, w: int, h: int, model_tag: str):
    detections = []
    if results and results[0].boxes is not None:
        for box in results[0].boxes:
            cls_id = int(box.cls[0].item())
            score = float(box.conf[0].item())
            x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
            cls_name = (
                model.names.get(cls_id, str(cls_id))
                if isinstance(model.names, dict)
                else model.names[cls_id]
            )
            detections.append(
                {
                    "classId": cls_id,
                    "className": cls_name,
                    "confidence": round(score, 4),
                    "sourceModel": model_tag,
                    "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                    "bboxNorm": [
                        round((y1 / max(h, 1)) * 1000),
                        round((x1 / max(w, 1)) * 1000),
                        round((y2 / max(h, 1)) * 1000),
                        round((x2 / max(w, 1)) * 1000),
                    ],
                }
            )
    return detections


@app.get("/health")
def health():
    return {
        "status": "ok",
        "models": [tag for tag, _ in LOADED_MODELS],
    }


@app.post("/detect")
def detect(req: DetectRequest):
    if not LOADED_MODELS:
        raise HTTPException(status_code=503, detail="No YOLO models loaded")
    try:
        img_bytes = base64.b64decode(req.imageBase64)
        img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        w, h = img.size

        detections = []
        for tag, model in LOADED_MODELS:
            res = model.predict(img, conf=req.conf, verbose=False)
            detections.extend(extract_detections(model, res, w, h, tag))

        detections.sort(key=lambda d: d["confidence"], reverse=True)
        return {"ok": True, "width": w, "height": h, "detections": detections[:10]}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("YOLO_PORT", "8001"))
    uvicorn.run(app, host="0.0.0.0", port=port)
