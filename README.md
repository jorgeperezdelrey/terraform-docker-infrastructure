# Terraform Docker Infrastructure

**5 containers · 2 networks · 1 persistent volume · 12 passing checks**

[Guía en español](GUIA.md) · [Test run](docs/test-run.txt) · [Infrastructure](infra/main.tf) · [Integration tests](tests/infra.test.mjs)

I used my [Docker Compose Task Manager](https://github.com/jorgemusin2005-droid/docker-compose-task-manager) to test whether I could reproduce the same environment without replacing its containers on every run. Terraform manages eight resources on one local Docker engine. A second plan reported zero changes, and all 12 sample tasks survived a full stop and restart.

## Architecture

```mermaid
flowchart LR
  browser["Browser · 127.0.0.1:18088"]
  subgraph web["tfboard-web · bridge"]
    gw["Nginx · 8080"]
    ui["React · 8080"]
    api["Node.js API · 3000"]
    gw -->|"/"| ui
    gw -->|"/api/"| api
  end
  subgraph private["tfboard-data · internal bridge"]
    db[("PostgreSQL · 5432")]
    kv[("Redis · 6379")]
  end
  browser --> gw
  api --> db
  api --> kv
  db --> volume[("tfboard-postgres · volume")]
```

The API belongs to both networks. Only Nginx publishes a host port, bound to loopback. PostgreSQL stores the board. Redis caches the latest revision. The **Servicios** view shows the topology and runs browser, API, database and cache probes every 30 seconds.

## Quick start

Use a local Linux container engine, Terraform 1.9+ (tested with 1.17.3), PowerShell 7.3+ and Node.js 22+ for the tests. The full deployment was tested on Windows 11 with Docker Desktop. The Linux socket is supported in the launcher but has not been tested separately. The first run downloads public packages, base images and the signed Docker provider. No cloud provider, billing configuration or API keys are required.

```powershell
git clone https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure.git
cd terraform-docker-infrastructure
pwsh -NoProfile -File ./lab.ps1 -Action Up
pwsh -NoProfile -File ./lab.ps1 -Action Test
```

Visit [the board](http://127.0.0.1:18088/) or [the service map](http://127.0.0.1:18088/#servicios) on the same machine while the stack is running. On Windows the shortcuts are **Iniciar.cmd**, **Comprobar.cmd** and **Parar.cmd**.

When you finish exploring, run `pwsh -NoProfile -File ./lab.ps1 -Action Stop` from the same directory.

| Operation | What happens |
| --- | --- |
| `Up` | Creates local secrets on the first run, resolves local image IDs, checks the plan, applies it and waits for health. Reuses cached images on later starts. |
| `Test` | Runs five Terraform tests, fails if the real plan contains changes, then runs seven live Node.js checks against the local demo. |
| `Plan` | Shows Terraform changes after initial setup without applying them. |
| `Rebuild` | Rebuilds the application images from source. May replace this project's containers. Keeps PostgreSQL data. |
| `Validate` | Runs Terraform formatting, validation and mock tests without starting containers. |
| `Stop` | Stops just the five labelled demo containers. Preserves the database volume and Terraform state. |

## Decisions demonstrated by the tests

- **Repeatability.** A second plan reported zero changes. Explicit memory and swap limits prevent drift caused by Docker defaults.
- **Network isolation.** Live Docker inspections verify the published address, both networks and their members. The data bridge has no external route.
- **Database access.** The API runs as a non-root process in a read-only container and connects as a non-superuser. The bootstrap and runtime passwords are separate. The launcher creates them outside the build contexts. Terraform sees mount paths only. Tests check both the state file and container environment variables for accidental exposure.
- **Data integrity.** UUID request keys prevent duplicate tasks on retry. Version comparisons reject stale updates and deletes. The tests create and clean up their own task. A separate stop/start check compared every task field before and after the restart.

## Scope and limits

This is a single-machine portfolio demo seeded with fictitious data. There is no user authentication or public endpoint. Keep it on loopback. The health checks cover application availability, not workload performance. Database bootstrap SQL runs on a fresh volume only. Local secret files require protection and should be backed up securely with the database. The volume has a Terraform destruction guard. Stopping containers leaves local disk space in use.

Never publish `.local/`, `.terraform/`, state files or saved plans. The source archive deliberately excludes them. The original working folder is needed to manage an existing deployment. Only one copy of this stack should run on an engine at once.

[Docker Desktop personal use](https://docs.docker.com/subscription-billing/desktop-license/) · [Terraform Docker provider](https://registry.terraform.io/providers/kreuzwerker/docker/4.7.0/docs)

