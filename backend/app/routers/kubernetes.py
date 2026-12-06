from fastapi import APIRouter, Depends, Query

from app.schemas.requests import ConfirmRequest, DeployRequest
from app.security.auth import require_confirmation, require_operator
from app.security.validators import LabEnv, ensure_dns_name, namespace_for
from app.services import kubernetes_service as k8s
from app.services.jobs import manager

router = APIRouter(prefix="/api/kubernetes", tags=["kubernetes"])
NsQuery = Query("kubeshield-hardened", description="One of the lab/system namespaces")


@router.get("/minikube")
async def minikube():
    return await k8s.minikube_status()


@router.post("/minikube/start")
async def start(actor: str = Depends(require_operator)):
    return manager.start("kubernetes.minikube", "Start Minikube", k8s.start_job, actor=actor, lock="minikube").summary()


@router.post("/minikube/stop")
async def stop(body: ConfirmRequest, actor: str = Depends(require_operator)):
    from app.services import settings_store
    require_confirmation(body.confirm, settings_store.current().minikube_profile)
    return manager.start("kubernetes.minikube", "Stop Minikube", k8s.stop_job, actor=actor, lock="minikube").summary()


@router.get("/cluster")
async def cluster():
    status = await k8s.minikube_status()
    if status["status"] != "running":
        return {"minikube": status, "available": False}
    version, nodes, namespaces = await k8s.cluster_version(), await k8s.nodes(), await k8s.namespaces()
    lab_pods = {}
    for env in LabEnv:
        lab_pods[env.value] = await k8s.pods(namespace_for(env))
    all_pods = [p for v in lab_pods.values() for p in v]
    return {
        "minikube": status, "available": True, "version": version, "nodes": nodes, "namespaces": namespaces,
        "pods": lab_pods,
        "summary": {
            "nodes": len(nodes), "namespaces": len(namespaces),
            "running_pods": sum(p["status"] == "Running" for p in all_pods),
            "failed_pods": sum(p["status"] not in ("Running", "Succeeded", "Pending", "ContainerCreating") for p in all_pods),
        },
    }


@router.get("/nodes")
async def nodes():
    return await k8s.nodes()


@router.get("/namespaces")
async def namespaces():
    return await k8s.namespaces()


@router.get("/pods")
async def pods(namespace: str = NsQuery):
    return await k8s.pods(namespace)


@router.get("/deployments")
async def deployments(namespace: str = NsQuery):
    return await k8s.deployments(namespace)


@router.get("/services")
async def services(namespace: str = NsQuery):
    return await k8s.services(namespace)


@router.get("/events")
async def events_(namespace: str = NsQuery):
    return await k8s.events(namespace)


@router.get("/yaml/{kind}/{name}")
async def resource_yaml(kind: str, name: str, namespace: str = NsQuery):
    return {"yaml": await k8s.resource_yaml(kind, namespace, ensure_dns_name(name))}


@router.get("/pods/{name}/logs")
async def pod_logs(name: str, namespace: str = NsQuery, tail: int = 200):
    return {"logs": await k8s.pod_logs(namespace, ensure_dns_name(name), tail)}


@router.post("/deploy/{env}")
async def deploy(env: LabEnv, body: DeployRequest, actor: str = Depends(require_operator)):
    job = manager.start("kubernetes.deploy", f"Deploy {env.value} environment ({body.source} image)",
                        lambda j: k8s.deploy_job(j, env, body.source), actor=actor, environment=env.value,
                        lock=f"deploy.{env.value}")
    return job.summary()


@router.post("/delete/{env}")
async def delete(env: LabEnv, body: ConfirmRequest, actor: str = Depends(require_operator)):
    require_confirmation(body.confirm, namespace_for(env))
    job = manager.start("kubernetes.delete", f"Delete {namespace_for(env)}", lambda j: k8s.delete_job(j, env),
                        actor=actor, environment=env.value, lock=f"deploy.{env.value}")
    return job.summary()


@router.post("/network-policy/verify")
async def verify_network_policy(actor: str = Depends(require_operator)):
    job = manager.start("kubernetes.network_probe", "Verify NetworkPolicy enforcement with live probes",
                        k8s.network_probe_job, actor=actor, environment="hardened", lock="network_probe")
    return job.summary()
