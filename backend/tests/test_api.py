from fastapi.testclient import TestClient

from app.main import app


def test_api_without_mongo_reports_honestly():
    with TestClient(app) as client:
        r = client.get("/api/system/mongodb")
        assert r.status_code == 200 and r.json()["status"] == "down"
        # endpoints that need MongoDB return a clear 503, never fake data
        assert client.get("/api/reports").status_code == 503
        assert client.get("/api/history/events").status_code == 503


def test_sensitive_endpoints_require_token():
    with TestClient(app) as client:
        assert client.post("/api/docker/build/hardened").status_code == 401
        assert client.post("/api/ansible/harden", json={"confirm": "HARDEN"}).status_code == 401
        r = client.post("/api/ansible/harden", json={"confirm": "nope"}, headers={"X-KubeShield-Token": "test-token"})
        assert r.status_code == 409


def test_invalid_environment_rejected():
    with TestClient(app) as client:
        assert client.get("/api/docker/images/production").status_code == 422
        r = client.get("/api/docker/dockerfile/hardened")
        assert r.status_code == 200 and "USER 10001" in r.json()["content"]
