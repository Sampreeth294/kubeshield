"""Security audit reports (JSON + PDF) built from live checks and MongoDB records."""
from __future__ import annotations

import json
import uuid
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.config import get_settings
from app.database.mongo import safe_insert, state, utcnow
from app.database.repository import serialize
from app.services import comparison_service, findings_service, kubernetes_service, settings_store

STATUS_COLOR = {"pass": colors.HexColor("#15803d"), "fail": colors.HexColor("#b91c1c"),
                "unknown": colors.HexColor("#a16207")}


def reports_dir() -> Path:
    path = get_settings().reports_dir / "audit"
    path.mkdir(parents=True, exist_ok=True)
    return path


async def _collect() -> dict:
    lab = settings_store.current()
    comparison = await comparison_service.compare(persist=True)
    images, ansible, findings, cluster = [], [], [], None
    if state.db is not None:
        images = [serialize(d) async for d in state.db.docker_images.find({}, {"_id": 0})]
        ansible = [serialize(d) async for d in state.db.ansible_executions.find(
            {}, {"stdout": 0, "stderr": 0, "_id": 0}).sort("started_at", -1).limit(15)]
        findings = [serialize(d) async for d in state.db.security_findings.find(
            {"status": "open", "severity": {"$in": ["critical", "high"]}}, {"_id": 0}).sort("severity", 1).limit(100)]
        cluster = serialize(await state.db.kubernetes_clusters.find_one({"profile": lab.minikube_profile}, {"_id": 0}))
    k8s = {"minikube": await kubernetes_service.minikube_status(), "cluster_record": cluster,
           "version": await kubernetes_service.cluster_version()}
    return {
        "project": {"name": "KubeShield", "description": "Kubernetes Security Hardening Automation",
                    "repository": str(get_settings().project_root.name), "minikube_profile": lab.minikube_profile,
                    "dockerhub_repository": f"{lab.dockerhub_username}/{lab.image_name}" if lab.dockerhub_username else None},
        "docker_images": images,
        "kubernetes": k8s,
        "comparison": comparison,
        "open_findings_by_severity": await findings_service.severity_counts(),
        "top_findings": findings,
        "ansible_executions": ansible,
        "remediation": [
            {"id": c["id"], "title": c["title"], "severity": c["severity"], "recommendation": c["recommendation"],
             "verification": c["verification"]}
            for c in comparison["remaining_issues"]
        ] + [
            {"id": c["id"], "title": c["title"], "severity": c["severity"], "recommendation": c["recommendation"],
             "verification": c["verification"], "environment": "insecure"}
            for c in comparison["environments"]["insecure"]["checks"] if c["status"] == "fail"
        ],
    }


def _pdf(path: Path, report: dict) -> None:
    styles = getSampleStyleSheet()
    small = ParagraphStyle("small", parent=styles["BodyText"], fontSize=8, leading=10)
    h1, h2 = styles["Title"], styles["Heading2"]
    doc = SimpleDocTemplate(str(path), pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm,
                            topMargin=16 * mm, bottomMargin=16 * mm, title=report["name"])
    comp = report["data"]["comparison"]
    envs = comp["environments"]
    story = [
        Paragraph("KubeShield Security Audit Report", h1),
        Paragraph(f"Report ID {report['report_id']} &nbsp;|&nbsp; Generated {report['generated_at']} UTC", small),
        Spacer(1, 6 * mm),
        Paragraph("1. Summary", h2),
    ]

    def table(rows, widths, header=True):
        t = Table(rows, colWidths=widths, repeatRows=1 if header else 0)
        style = [("FONTSIZE", (0, 0), (-1, -1), 8), ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#cbd5e1")),
                 ("VALIGN", (0, 0), (-1, -1), "TOP")]
        if header:
            style += [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                      ("TEXTCOLOR", (0, 0), (-1, 0), colors.white)]
        t.setStyle(TableStyle(style))
        return t

    rows = [["Environment", "Score", "Passed", "Failed", "Unknown", "Image", "Size (MB)"]]
    for env in ("insecure", "hardened"):
        e = envs[env]
        size = e["image"]["size_bytes"]
        rows.append([env, f"{e['score']['score']}/100", e["score"]["passed"], e["score"]["failed"],
                     e["score"]["unknown"], e["image"]["ref"], f"{size / 1048576:.0f}" if size else "-"])
    story += [table(rows, [24 * mm, 16 * mm, 15 * mm, 15 * mm, 17 * mm, 48 * mm, 20 * mm]), Spacer(1, 3 * mm),
              Paragraph(envs["hardened"]["score"]["method"], small), Spacer(1, 5 * mm),
              Paragraph("2. Before-and-after comparison", h2)]

    rows = [["Category", "Insecure", "Hardened"]]
    for cat in comp["categories"]:
        rows.append([cat["label"], f"{cat['insecure']['status']} ({cat['insecure']['passed']}/{cat['insecure']['total']})",
                     f"{cat['hardened']['status']} ({cat['hardened']['passed']}/{cat['hardened']['total']})"])
    story.append(table(rows, [70 * mm, 50 * mm, 50 * mm]))

    story += [PageBreak(), Paragraph("3. Individual check results", h2)]
    rows = [["ID", "Check", "Sev.", "Insecure", "Hardened", "Hardened evidence"]]
    ins = {c["id"]: c for c in envs["insecure"]["checks"]}
    for c in envs["hardened"]["checks"]:
        rows.append([c["id"], Paragraph(c["title"], small), c["severity"], ins.get(c["id"], {}).get("status", "-"),
                     c["status"], Paragraph(c["evidence"] or "-", small)])
    t = table(rows, [13 * mm, 45 * mm, 14 * mm, 17 * mm, 17 * mm, 72 * mm])
    for i, c in enumerate(envs["hardened"]["checks"], start=1):
        t.setStyle(TableStyle([("TEXTCOLOR", (4, i), (4, i), STATUS_COLOR.get(c["status"], colors.black)),
                               ("TEXTCOLOR", (3, i), (3, i), STATUS_COLOR.get(ins.get(c["id"], {}).get("status"), colors.black))]))
    story.append(t)

    story += [Spacer(1, 5 * mm), Paragraph("4. Docker images", h2)]
    rows = [["Image", "Registry", "Size (MB)", "User", "Vulnerabilities (C/H/M/L)", "Digest"]]
    for img in report["data"]["docker_images"]:
        v = img.get("vulnerabilities") or {}
        rows.append([f"{img.get('image_name')}:{img.get('tag')}", img.get("registry"),
                     f"{(img.get('image_size') or 0) / 1048576:.0f}" if img.get("image_size") else "-",
                     img.get("user") or "-", f"{v.get('critical', '-')}/{v.get('high', '-')}/{v.get('medium', '-')}/{v.get('low', '-')}",
                     Paragraph((img.get("image_digest") or "-")[:30], small)])
    story.append(table(rows, [40 * mm, 18 * mm, 18 * mm, 25 * mm, 35 * mm, 42 * mm]))

    k8s = report["data"]["kubernetes"]
    story += [Spacer(1, 5 * mm), Paragraph("5. Kubernetes environment", h2),
              Paragraph(f"Minikube profile <b>{k8s['minikube'].get('profile')}</b>: {k8s['minikube'].get('status')}; "
                        f"server version {k8s['version'].get('server') or 'n/a'}", styles["BodyText"])]

    sev = report["data"]["open_findings_by_severity"]
    story += [Spacer(1, 5 * mm), Paragraph("6. Open security findings", h2),
              Paragraph(" &nbsp; ".join(f"{k.title()}: <b>{v}</b>" for k, v in sev.items()), styles["BodyText"])]
    rows = [["Env", "Source", "Severity", "Finding", "Resource"]]
    for f in report["data"]["top_findings"][:40]:
        rows.append([f.get("environment"), f.get("source"), f.get("severity"), Paragraph(f.get("title") or "", small),
                     Paragraph(str(f.get("resource") or ""), small)])
    story.append(table(rows, [18 * mm, 26 * mm, 16 * mm, 70 * mm, 48 * mm]))

    story += [PageBreak(), Paragraph("7. Ansible execution history", h2)]
    rows = [["Playbook", "Status", "Started", "Duration (s)", "Tasks"]]
    for a in report["data"]["ansible_executions"]:
        rows.append([a.get("playbook_name"), a.get("status"), (a.get("started_at") or "")[:19],
                     f"{a.get('duration_s') or 0:.0f}", len(a.get("tasks") or [])])
    story.append(table(rows, [55 * mm, 22 * mm, 45 * mm, 25 * mm, 18 * mm]))

    story += [Spacer(1, 5 * mm), Paragraph("8. Remediation recommendations", h2)]
    for r in report["data"]["remediation"]:
        env = r.get("environment", "hardened")
        story.append(Paragraph(f"<b>{r['id']} [{r['severity']}] ({env})</b> {r['title']}: {r['recommendation']} "
                               f"<i>Verify:</i> <font face='Courier'>{r['verification']}</font>", small))
        story.append(Spacer(1, 1.5 * mm))
    if not report["data"]["remediation"]:
        story.append(Paragraph("No outstanding issues.", styles["BodyText"]))
    doc.build(story)


async def generate(actor: str) -> dict:
    report_id = f"KS-{utcnow():%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:4]}"
    generated = utcnow()
    data = await _collect()
    report = {"report_id": report_id, "name": f"KubeShield audit {generated:%Y-%m-%d %H:%M}",
              "generated_at": generated.strftime("%Y-%m-%d %H:%M:%S"), "data": data}
    json_path = reports_dir() / f"{report_id}.json"
    pdf_path = reports_dir() / f"{report_id}.pdf"
    json_path.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    _pdf(pdf_path, report)
    envs = data["comparison"]["environments"]
    meta = {
        "report_id": report_id, "name": report["name"], "generated_at": generated, "generated_by": actor,
        "status": "completed",
        "scores": {e: envs[e]["score"]["score"] for e in envs},
        "finding_count": sum(data["open_findings_by_severity"].values()),
        "findings_by_severity": data["open_findings_by_severity"],
        "files": {"json": str(json_path.name), "pdf": str(pdf_path.name)},
    }
    await safe_insert("audit_reports", dict(meta))
    return serialize(meta)


def file_path(report_id: str, fmt: str) -> Path | None:
    if fmt not in ("json", "pdf") or not report_id.replace("-", "").isalnum():
        return None
    path = reports_dir() / f"{report_id}.{fmt}"
    return path if path.exists() else None
