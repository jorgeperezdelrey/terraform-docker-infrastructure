# Terraform Docker Infrastructure

[![Terraform and Docker CI](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/workflows/verify.yml) · [Guía en español](GUIA.md) · [Windows test report](docs/test-run.txt) · [Troubleshooting a Linux build](docs/linux-provider-lock.md)

**Can I tell a failed service from a failed health check?** I built a local observability lab around my [Docker Compose task board](https://github.com/jorgemusin2005-droid/docker-compose-task-manager). Terraform deploys the application and its monitors on one Docker engine. Prometheus evaluates four alerts. Grafana loads a dashboard automatically.

![Grafana shows a single failed frontend check during a deployment, followed by recovery. All five services are healthy again.](docs/grafana.png)

**Reading the capture** · Replacing the React container briefly interrupted the board. The red mark in the React row is one failed check. The other services stayed green. The five-minute success rate dipped to 98.3% and the board recovered before the 15-second alert threshold.

<details>
<summary>Compare with five minutes of successful checks</summary>

![Grafana with all five services healthy, 100% web probe success and no active alerts.](docs/grafana-healthy.png)

</details>

| Open on the Docker host | What to try |
| --- | --- |
| [Task Manager](http://127.0.0.1:18088/) · [Services](http://127.0.0.1:18088/#servicios) | Edit a sample task or follow the monitoring links from the service map. |
| [Grafana](http://127.0.0.1:13000/d/tfboard/task-manager-salud-de-los-servicios) | Inspect availability, p95 probe latency, service history and active alerts. Read-only access on this machine. |
| [Prometheus targets](http://127.0.0.1:19090/targets) · [Alerts](http://127.0.0.1:19090/alerts) | Check the probe, Grafana and Prometheus scrape jobs. Inspect pending and firing alerts. |

## Quick start

Use Terraform 1.x (1.9 or later), PowerShell 7.3+, Node.js 22+ and a local Linux container engine. The workflow uses Ubuntu 24.04 with Terraform 1.17.3 and Node.js 24. The [local run](docs/test-run.txt) used Windows 11 with Docker Desktop. The first run downloads public images, packages and the Docker provider.

For a fresh install, clone the repository. If the lab is already running, keep using the original directory so Terraform can find its state and local credentials.

```powershell
git clone https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure.git
cd terraform-docker-infrastructure
```

From the project directory, start the services and verify the deployment.

```powershell
pwsh -NoProfile -File ./lab.ps1 -Action Up
pwsh -NoProfile -File ./lab.ps1 -Action Test
```

Open [the board](http://127.0.0.1:18088/) or [the service map](http://127.0.0.1:18088/#servicios) on the same machine. The map refreshes every 30 seconds. On Windows you can use **Iniciar.cmd**, **Comprobar.cmd** and **Parar.cmd**.

When finished, run `pwsh -NoProfile -File ./lab.ps1 -Action Stop` from the same directory.

<details>
<summary>All launcher commands</summary>

| Operation | What happens |
| --- | --- |
| `Up` | Creates local secrets on the first run, resolves local image IDs, checks the plan, applies it and waits for health. Reuses cached images on later starts. |
| `Test` | Runs seven Terraform tests, rejects pending changes and runs 13 Node.js tests, including isolated alert simulations. |
| `Plan` | Shows Terraform changes after initial setup without applying them. |
| `Rebuild` | Rebuilds the application and monitoring images after source changes. May replace this project's containers. Keeps PostgreSQL data. |
| `Validate` | Runs Terraform formatting, validation and mock tests without starting containers. |
| `Stop` | Stops the eight labelled containers. Preserves all three named volumes and local Terraform state. |

</details>

## Architecture

Terraform manages **8 containers, 4 bridges and 3 named volumes**. The [application network diagram](docs/architecture.svg) covers the original five services. The [monitoring resources](infra/observability.tf) add three containers.

```mermaid
flowchart LR
  browser[Local browser] -->|18088| gateway[Nginx]
  gateway --> ui[React HTML]
  gateway --> api[Node.js API]
  api --> db[(PostgreSQL)]
  api --> cache[(Redis)]
  browser -->|13000| grafana[Grafana]
  browser -->|19090| prom[Prometheus]
  grafana -->|PromQL| prom
  prom -->|5 s| probe[HTTP probe]
  prom -. metrics .-> grafana
  probe -. health and HTML .-> gateway
  probe -. HTML .-> ui
  probe -. health JSON .-> api
```

- **Web and data** · Nginx routes requests to React and Node.js. Only the API joins both application networks. PostgreSQL and Redis stay on the internal data bridge.
- **Monitoring** · A [read-only Node.js probe](monitoring/probe/probe.mjs) joins the web and internal monitoring bridges. Its four fixed checks read health endpoints and HTML. It has no database credentials, Docker socket or published port.
- **Console access** · Prometheus and Grafana share the monitoring bridge and a separate console bridge. Docker Desktop needed a non-internal bridge for host access. All three published ports bind to `127.0.0.1`.
- **Storage** · PostgreSQL, Prometheus and Grafana use separate volumes. Prometheus targets 48 hours or 256 MB of retained samples, whichever comes first. The write-ahead log and active data can use additional space.

## What the numbers mean

The [dashboard](monitoring/grafana/dashboard.json) refreshes every five seconds. The web success rate is the fraction of available samples where Nginx returned the board HTML. The p95 is calculated from successful HTTP probes over five minutes. These figures describe checks from Docker. Browser rendering time, user traffic and periods without samples are outside their scope.

PostgreSQL and Redis status comes from the API's `SELECT 1` and `PING`. When the API is unreachable both dependencies become **unknown** (`-1`). Only a confirmed failure (`0`) triggers a service alert. Prometheus also checks for an unavailable probe or board after 15 seconds and an unavailable Grafana after 30 seconds. [Alert rules](monitoring/prometheus/alerts.yml) run locally without email or external notification services.

## Evidence

| Verification | Source |
| --- | --- |
| Seven Terraform plan tests cover the local engine, image IDs, network isolation, loopback and secret mounts. | [Mock provider tests](infra/tests/boundaries.tftest.hcl) |
| Seven application tests cover task behaviour, Redis, resource permissions and private data services. | [HTTP tests](tests/board.test.mjs) · [Docker checks](tests/infra.test.mjs) |
| Six monitoring tests cover the running stack, 19 dashboard queries, the React links and all alert rules. | [Monitoring tests](tests/monitoring.test.mjs) · [Isolated promtool cases](tests/rules.test.yml) |

The [Windows run](docs/test-run.txt) passed all 20 tests. The next Terraform plan had zero changes and all 12 original task records matched after the upgrade. The [workflow](.github/workflows/verify.yml) also compares task contents across a stop and restart. The [previous Ubuntu run](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/runs/49365003154) covers the original application.

## What changed during testing

- **Terraform kept proposing changes.** Docker assigned swap limits automatically. Setting them explicitly in [the container definitions](infra/main.tf) made the next plan stable.
- **Validation passed on Windows and stopped on Ubuntu.** The Linux provider package needed a matching checksum. [Failure log, one-line fix and verification](docs/linux-provider-lock.md).

## Scope and limits

This single-machine lab uses fictional data. Keep the ports on loopback. Anyone with local access can use the board, view Grafana and query Prometheus. When the machine or Prometheus is down, there is no independent monitor. The lab uses local CPU, RAM and disk. It requires no cloud account, billing setup or remote metrics storage.

The [launcher](lab.ps1) creates separate passwords for PostgreSQL, the app role and Grafana outside the image build contexts. Keep `.local/`, Terraform state and saved plans private. The bootstrap SQL runs only on a fresh PostgreSQL volume.

[Grafana provisioning](https://grafana.com/docs/grafana/latest/administration/provisioning/) · [Prometheus storage](https://prometheus.io/docs/prometheus/latest/storage/) · [Docker provider](https://registry.terraform.io/providers/kreuzwerker/docker/4.7.0/docs) · [MIT licence](LICENSE)
