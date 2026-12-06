"""
CivicPulse 111-Issue Recognition Evaluation Framework.

Separates the 111 canonical civic issues into:
  - Track A: Object Detection (YOLO11s classes)
  - Track B: Scene Classification (Gemini Vision)
  - Track C: Non-Visual / Telemetry (excluded from static-photo vision accuracy)

Never fabricates metrics: issues without verified test data are explicitly
reported as "Not evaluated (insufficient test data)".
"""

import argparse
import csv
import json
from pathlib import Path


YOLO_ISSUE_MAP = {
    "rd-001": "Pothole Issues",
    "rd-002": "Pothole Issues",
    "rd-003": "Pothole Issues",
    "rd-004": "Open / Damaged Manhole",
    "rd-005": "Open / Damaged Manhole",
    "rd-006": "Damaged Road issues",
    "rd-007": "Damaged Road issues",
    "rd-008": "Damaged Road issues",
    "rd-014": "Damaged Road issues",
    "rd-018": "Damaged concrete structures",
    "wt-001": "Drainage Overflow / Open Drainage",
    "wt-002": "Drainage Overflow / Open Drainage",
    "wt-007": "Drainage Overflow / Open Drainage",
    "wt-008": "Drainage Overflow / Open Drainage",
    "wt-011": "Drainage Overflow / Open Drainage",
    "wt-012": "Drainage Overflow / Open Drainage",
    "sw-001": "Littering/Garbage on Public Places",
    "sw-002": "Littering/Garbage on Public Places",
    "sw-005": "Littering/Garbage on Public Places",
    "sw-006": "Littering/Garbage on Public Places",
    "sw-009": "Littering/Garbage on Public Places",
    "sw-010": "Littering/Garbage on Public Places",
    "sw-013": "Littering/Garbage on Public Places",
    "sw-003": "Dead Animal Pollution",
    "tr-003": "Broken Road Sign Issues",
    "tr-009": "Broken Road Sign Issues",
    "tr-004": "Illegal Parking Issues",
    "tr-006": "Illegal Parking Issues",
    "tr-007": "Illegal Parking Issues",
    "pk-001": "Fallen trees",
    "pk-002": "Fallen trees",
    "pk-005": "Vandalism Issues",
    "lt-005": "Damaged Electric wires and poles",
    "lt-006": "Damaged Electric wires and poles",
    "lt-007": "Damaged Electric wires and poles",
    "lt-011": "Damaged Electric wires and poles",
    "lt-014": "Damaged Electric wires and poles",
}

NON_VISUAL_IDS = {"wt-005", "wt-006", "wt-014", "ph-004", "ph-008", "sw-008", "lt-010"}


def compute_prf(tp: int, fp: int, fn: int):
    precision = round(tp / (tp + fp), 4) if (tp + fp) > 0 else None
    recall = round(tp / (tp + fn), 4) if (tp + fn) > 0 else None
    f1 = (
        round(2 * precision * recall / (precision + recall), 4)
        if precision is not None and recall is not None and (precision + recall) > 0
        else None
    )
    return precision, recall, f1


def build_evaluation_report(catalog_path: Path, results_json: Path | None = None, out_csv: Path | None = None):
    issues = json.loads(catalog_path.read_text(encoding="utf-8"))
    observed = json.loads(results_json.read_text(encoding="utf-8")) if results_json and results_json.exists() else {}

    rows = []
    summary = {"Track A": 0, "Track B": 0, "Track C": 0, "Evaluated": 0, "Not Evaluated": 0}

    for item in issues:
        iid = item["id"]
        if iid in NON_VISUAL_IDS:
            track = "Track C: Non-Visual / Telemetry"
            summary["Track C"] += 1
            status = "Not implemented (non-visual)"
            tp = fp = fn = samples = 0
            p = r = f1 = None
        elif iid in YOLO_ISSUE_MAP:
            track = "Track A: Object Detection"
            summary["Track A"] += 1
            rec = observed.get(iid) or observed.get(YOLO_ISSUE_MAP[iid]) or {}
            samples = int(rec.get("samples", 0))
            tp = int(rec.get("tp", 0))
            fp = int(rec.get("fp", 0))
            fn = int(rec.get("fn", 0))
            if samples >= 30:
                p, r, f1 = compute_prf(tp, fp, fn)
                status = "Evaluated"
                summary["Evaluated"] += 1
            else:
                p = r = f1 = None
                status = "Not evaluated (insufficient test data)"
                summary["Not Evaluated"] += 1
        else:
            track = "Track B: Scene Classification"
            summary["Track B"] += 1
            rec = observed.get(iid) or {}
            samples = int(rec.get("samples", 0))
            tp = int(rec.get("tp", 0))
            fp = int(rec.get("fp", 0))
            fn = int(rec.get("fn", 0))
            if samples >= 30:
                p, r, f1 = compute_prf(tp, fp, fn)
                status = "Evaluated"
                summary["Evaluated"] += 1
            else:
                p = r = f1 = None
                status = "Not evaluated (insufficient test data)"
                summary["Not Evaluated"] += 1

        rows.append({
            "issue_id": iid,
            "title": item["title"],
            "category": item["category"],
            "department": item["department"],
            "track": track,
            "yolo_class": YOLO_ISSUE_MAP.get(iid, ""),
            "samples": samples,
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": "" if p is None else p,
            "recall": "" if r is None else r,
            "f1": "" if f1 is None else f1,
            "evaluation_status": status,
        })

    if out_csv:
        out_csv.parent.mkdir(parents=True, exist_ok=True)
        with open(out_csv, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
            writer.writeheader()
            writer.writerows(rows)

    return summary, rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="CivicPulse 111-Issue Evaluation Framework")
    default_catalog = Path(__file__).resolve().parent.parent / "data" / "civicIssues.json"
    parser.add_argument("--catalog", type=Path, default=default_catalog)
    parser.add_argument("--results", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args()

    summary, rows = build_evaluation_report(args.catalog, args.results, args.out)
    print(json.dumps({"total_issues": len(rows), "summary": summary}, indent=2))
