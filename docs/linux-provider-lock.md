# Why a Windows test passed and the Ubuntu job stopped

**Symptom.** The five mock plans passed on Windows. The [first Ubuntu run](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/runs/49364740232) installed the Docker provider, then stopped at `terraform validate` before Docker started any containers.

```text
the cached package for registry.terraform.io/kreuzwerker/docker 4.7.0 (in .terraform/providers)
does not match any of the checksums recorded in the dependency lock file
```

## Diagnosis

I compared the job log with the [original lock file](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/blob/32b2b60dd6f8874908f99e6ea30985b74e6b82fd/infra/.terraform.lock.hcl). The lock contained archive checksums and a package hash for the Windows installation. The Linux runner needed a package hash for its own platform. With `-lockfile=readonly`, initialization could not add it. Even mock tests need the provider schema.

## Fix

From the repository root, I requested checksums for both platforms from the provider registry.

```sh
terraform -chdir=infra providers lock -platform=linux_amd64 -platform=windows_amd64 kreuzwerker/docker
git diff -- infra/.terraform.lock.hcl
```

The [reviewed change](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/commit/e5a0f90ef2068883908c1d9b49571f9805c35de7) added one `h1:` entry. The provider stayed at 4.7.0. All previous hashes remained and CI still uses a read-only lock file.

## Verification

- **Windows amd64** · `pwsh -NoProfile -File ./lab.ps1 -Action Validate` passed all five mock plans.
- **Linux amd64** · [The next Ubuntu run](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/runs/49365003154) passed all five mock plans and seven integration tests. A second plan reported zero changes and all 12 tasks survived the restart.

The [verification workflow](../.github/workflows/verify.yml) reports deployment, the second plan, live tests and restart persistence as separate steps. When adding another operating system or architecture, inspect the package source, signing information and lock diff before committing it.

[Terraform dependency lock file](https://developer.hashicorp.com/terraform/language/files/dependency-lock) · [Back to the project](../README.md)
