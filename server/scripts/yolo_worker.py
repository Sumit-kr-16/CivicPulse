import base64
import io
import json
import os
import sys
from pathlib import Path

from PIL import Image
from ultralytics import YOLO


def extract_detections(model, results, w, h, model_tag):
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


def main():
    models_dir = Path(__file__).resolve().parent.parent / "models"
    primary_path = os.environ.get("YOLO_MODEL_PATH", str(models_dir / "civic_10cls_best.pt"))
    secondary_path = os.environ.get("YOLO_MERGED_MODEL_PATH", str(models_dir / "civic_merged_best.pt"))

    loaded_models = []
    if os.path.exists(primary_path):
        loaded_models.append(("civic_10cls_best.pt", YOLO(primary_path)))
    if os.path.exists(secondary_path):
        loaded_models.append(("civic_merged_best.pt", YOLO(secondary_path)))

    if not loaded_models:
        print(json.dumps({"ready": False, "error": f"No YOLO models found in {models_dir}"}), flush=True)
        sys.exit(1)

    all_classes = {}
    for tag, m in loaded_models:
        all_classes[tag] = m.names

    print(
        json.dumps(
            {
                "ready": True,
                "model": ", ".join(tag for tag, _ in loaded_models),
                "classes": loaded_models[0][1].names,
                "models": list(all_classes.keys()),
            }
        ),
        flush=True,
    )

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            image_b64 = req.get("imageBase64", "")
            conf = float(req.get("conf", 0.45))

            img_bytes = base64.b64decode(image_b64)
            img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
            w, h = img.size

            detections = []
            for tag, m in loaded_models:
                res = m.predict(img, conf=conf, verbose=False)
                detections.extend(extract_detections(m, res, w, h, tag))

            detections.sort(key=lambda d: d["confidence"], reverse=True)
            print(
                json.dumps(
                    {
                        "id": req_id,
                        "ok": True,
                        "width": w,
                        "height": h,
                        "detections": detections[:10],
                    }
                ),
                flush=True,
            )
        except Exception as exc:
            print(json.dumps({"id": req_id, "ok": False, "error": str(exc)}), flush=True)


if __name__ == "__main__":
    main()
