# Terraform Docker Infrastructure

[![Terraform and Docker CI](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/workflows/verify.yml) · [Guía en español](GUIA.md) · [Windows test report](docs/test-run.txt) · [Troubleshooting a Linux build](docs/linux-provider-lock.md)

Can I redeploy a five-service task board without replacing healthy containers or losing data? I used my [Docker Compose app](https://github.com/jorgemusin2005-droid/docker-compose-task-manager) as the workload. Terraform manages five containers, two networks and a PostgreSQL volume on a single Docker engine.

**Result** · [On Ubuntu](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/runs/49365003154), the second plan reported zero changes. All 12 sample tasks retained every field across a stop and restart.

## Architecture

![Nginx routes browser requests to React and Node.js. The API connects the web network to the private PostgreSQL and Redis network.](docs/architecture.svg)

Only Nginx publishes a host port, bound to `127.0.0.1:18088`. The API is the only service on both networks. PostgreSQL stores tasks in the `tfboard-postgres` volume. Redis caches the current board revision.

## What the tests prove

| Check | Evidence |
| --- | --- |
| A plan exposes just the local gateway and keeps data services internal. | [Five Terraform mock plans](infra/tests/boundaries.tftest.hcl) |
| The real containers have the expected networks, privileges, mounts and port bindings. | [Four Docker checks](tests/infra.test.mjs) |
| A retry returns the original task ID. A stale edit or delete returns HTTP 409. | [Three API tests through Nginx](tests/board.test.mjs) |
| A repeated plan has no pending changes and every task survives a restart. | [Ubuntu workflow](.github/workflows/verify.yml) · [Run history](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/workflows/verify.yml) |

In addition to the 12 automated tests, the workflow compares every field of the 12 fictional tasks before and after restarting all five containers.

## Quick start

Use Terraform 1.x (1.9 or later), PowerShell 7.3+, Node.js 22+ and a local Linux container engine. The workflow uses Ubuntu 24.04 with Terraform 1.17.3 and Node.js 24. The [local run](docs/test-run.txt) used Windows 11 with Docker Desktop. The first run downloads public images, packages and the Docker provider.

```powershell
git clone https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure.git
cd terraform-docker-infrastructure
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
| `Test` | Runs five Terraform tests, fails if the real plan contains changes, then runs seven live Node.js checks against the local demo. |
| `Plan` | Shows Terraform changes after initial setup without applying them. |
| `Rebuild` | Rebuilds the application images from source. May replace this project's containers. Keeps PostgreSQL data. |
| `Validate` | Runs Terraform formatting, validation and mock tests without starting containers. |
| `Stop` | Stops just the five labelled demo containers. Preserves the database volume and Terraform state. |

</details>

## What changed during testing

- **Terraform kept proposing changes.** Docker assigned swap limits automatically. Setting them explicitly in [the container definitions](infra/main.tf) made the next plan stable.
- **Validation passed on Windows and stopped on Ubuntu.** The Linux provider package needed a matching checksum. [Failure log, one-line fix and verification](docs/linux-provider-lock.md).

## Scope and limits

This is a single-machine lab with fictional data and no sign-in. Keep the port on loopback. The health checks measure availability. They do not measure throughput or recovery after a host failure.

The [launcher](lab.ps1) creates separate passwords for PostgreSQL and the application outside the image build contexts. Store `.local/`, Terraform state and saved plans securely. Never commit them. Reuse the original working directory for an existing stack. Stopping containers leaves the database volume in place. The bootstrap SQL runs only on a fresh volume.

[Docker provider](https://registry.terraform.io/providers/kreuzwerker/docker/4.7.0/docs) · [MIT licence](LICENSE)
