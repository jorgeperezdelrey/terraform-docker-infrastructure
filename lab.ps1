#requires -Version 7.3
[CmdletBinding()]
param([ValidateSet('Up','Test','Stop','Plan','Rebuild','Validate')][string]$Action='Up')
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$address = 'http://127.0.0.1:18088'
$engine = if ($IsWindows) { 'npipe:////./pipe/dockerDesktopLinuxEngine' } elseif ($IsLinux) { 'unix:///var/run/docker.sock' } else { throw 'Use Windows with Docker Desktop or Linux with Docker Engine.' }
# The launchers start this script in a dedicated process. Ignore remote contexts.
foreach ($entry in @(Get-ChildItem Env: | Where-Object Name -Match '^(TF_|DOCKER_|BUILDX_|BUILDKIT_HOST)')) {
    [Environment]::SetEnvironmentVariable($entry.Name,$null,'Process')
}
$env:DOCKER_HOST = $engine
$env:BUILDX_BUILDER = 'default'
$env:TF_VAR_engine = $engine
$env:CHECKPOINT_DISABLE = '1'
$env:TF_IN_AUTOMATION = '1'
$env:TF_INPUT = '0'
$env:DOCKER_CLI_HINTS = 'false'
$names = @('tfboard-database','tfboard-cache','tfboard-api','tfboard-frontend','tfboard-gateway')
$tags = [ordered]@{
    database='tfboard-database:dev'
    cache='redis:7.4-alpine'
    api='tfboard-backend-api:dev'
    frontend='tfboard-frontend:dev'
    gateway='tfboard-gateway:dev'
}
$folders = @{database='postgres'; api='apps/backend'; frontend='apps/frontend'; gateway='nginx'}
function Invoke-Engine {
    & docker --host $engine @args
    if ($LASTEXITCODE) {throw "Docker failed: $($args[0])"}
}
function Invoke-TerraformLocal {
    & $tf -chdir=infra @args
    if ($LASTEXITCODE) { throw "Terraform failed: $($args[0])" }
}
function Get-LabContainers {
    $items = @(Invoke-Engine ps -a --filter 'label=lab.stack=tfboard' --format '{{.Names}}')
    foreach ($n in $items) {if ($n -notin $names) {throw 'Unexpected container with the lab label.'}}
    return $items
}
function Wait-LabHealth {
    $deadline = (Get-Date).AddSeconds(110)
    do {
        $health = $null
        try {
            $r = Invoke-WebRequest "$address/api/health" -NoProxy -TimeoutSec 4 -MaximumRedirection 0
            if ($r.Headers['X-Lab-Stack'] -contains 'tfboard') {
                $health = $r.Content | ConvertFrom-Json
                if ($health.api -and $health.postgres -and $health.redis) {
                    $front = Invoke-WebRequest $address -NoProxy -TimeoutSec 4 -MaximumRedirection 0
                    if ($front.Content -match 'id="root"') {
                        $ready = @(Invoke-Engine ps --filter 'label=lab.stack=tfboard' --filter 'health=healthy' --format '{{.Names}}')
                        if ($ready.Count -eq 5) { return }
                    }
                }
            }
        } catch { $health = $null }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)
    throw 'La demo no responde. Revisa Docker Desktop y el puerto 18088.'
}
function Assert-LocalPlan($Plan) {
    $resources = @($Plan.resource_changes | Where-Object mode -EQ 'managed')
    $expected = $names + @('tfboard-web','tfboard-data','tfboard-postgres')
    if ($resources.Count -ne 8) { throw 'Unexpected resource count.' }
    foreach ($r in $resources) {
        $after = $r.change.after
        if ($null -eq $after -or $after.name -notin $expected -or $r.provider_name -ne 'registry.terraform.io/kreuzwerker/docker') {
            throw 'Unexpected provider, removal or resource.'
        }
        if ($r.change.actions -contains 'delete' -and ($r.type -ne 'docker_container' -or
            $r.change.before.name -ne $after.name -or $r.change.before.labels.value -notcontains 'tfboard')) {
            throw 'Only replacement of managed lab containers is allowed.'
        }
        if ($r.type -eq 'docker_container') {
            $ports = @($after.ports | Where-Object { $null -ne $_ })
            if ($after.name -eq 'tfboard-gateway') {
                if ($ports.Count -ne 1 -or $ports[0].ip -ne '127.0.0.1' -or $ports[0].external -ne 18088) {throw 'Invalid entrypoint.'}
            } elseif ($ports.Count) { throw 'A private service has a published port.' }
        }
    }
    if (Compare-Object @($resources | ForEach-Object {$_.change.after.name}) $expected) { throw 'Unexpected stack.' }
}
if ($Action -ne 'Validate') {
    $os = & docker --host $engine version --format '{{.Server.Os}}' 2>$null
    if ($LASTEXITCODE -and $IsWindows -and $Action -in @('Up','Rebuild')) {
        & docker desktop start --timeout 120
        $os = & docker --host $engine version --format '{{.Server.Os}}' 2>$null
    }
    if ($LASTEXITCODE -or $os -ne 'linux') { throw 'Inicia el motor local de contenedores Linux.' }
    $owned = @(Get-LabContainers)
    if ($Action -eq 'Stop') {
        foreach ($n in @('tfboard-gateway','tfboard-frontend','tfboard-api','tfboard-cache','tfboard-database')) {
            if ($n -in $owned) { Invoke-Engine stop $n }
        }
        Write-Host 'Demo parada. Se conservan las tareas y el volumen.'
        exit 0
    }
}
$portable = Join-Path $PSScriptRoot '../../work/local-docker-lab/terraform.exe'
if ($IsWindows -and (Test-Path -LiteralPath $portable)) {
    if ((Get-FileHash -LiteralPath $portable).Hash -ne '5B4EA21CC8A98D83ADFD9BE7780CAC58CBE51F7F3B0B07C5D1667B2EB6014F0C') { throw 'Terraform checksum mismatch.' }
    $tf = (Resolve-Path $portable).Path
} else { $tf = (Get-Command terraform -CommandType Application | Select-Object -First 1).Source }
if (!(Test-Path -LiteralPath 'infra/.terraform/providers')) {
    Invoke-TerraformLocal init -backend=false -input=false -no-color -lockfile=readonly
}
Invoke-TerraformLocal fmt -check -recursive -no-color
Invoke-TerraformLocal validate -no-color
if ($Action -in @('Validate','Test')) {
    Invoke-TerraformLocal test -no-color
    if ($Action -eq 'Validate') { exit 0 }
}
if ($Action -in @('Up','Rebuild')) {
    $state = Test-Path -LiteralPath 'infra/terraform.tfstate'
    $volume = @(Invoke-Engine volume ls --format '{{.Name}}' --filter 'name=^tfboard-postgres$')
    if (!$state -and ($volume.Count -or $owned.Count)) { throw 'Ya existe otra copia activa. Utiliza su carpeta original para evitar interferencias.' }
    if (!$state -and ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains 18088)) { throw 'El puerto 18088 esta ocupado.' }
    if (!(Test-Path -LiteralPath '.local')) { New-Item -ItemType Directory -Path '.local' | Out-Null }
    if ($IsLinux) { & chmod 700 .local }
    foreach ($file in @('.local/db-admin','.local/db-password')) {
        if (!(Test-Path -LiteralPath $file)) {
            if ($volume.Count) { throw 'Faltan las claves del volumen existente. Recupera la carpeta .local original.' }
            [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)) | Set-Content -LiteralPath $file -Encoding ascii -NoNewline
        }
        if ($IsLinux) { & chmod 644 $file }
    }
    $ids = @{}
    $saved = if (Test-Path -LiteralPath '.local/images.tfvars.json') { (Get-Content '.local/images.tfvars.json' -Raw | ConvertFrom-Json -AsHashtable).images } else { @{} }
    foreach ($key in $tags.Keys) {
        $tag = $tags[$key]
        if ($Action -eq 'Up' -and $saved.Contains($key) -and $saved[$key] -match '^sha256:[a-f0-9]{64}$') {
            $id = & docker --host $engine image inspect --format '{{.Id}}' $saved[$key] 2>$null
            if (!$LASTEXITCODE -and $id -eq $saved[$key]) { $ids[$key]=$id; continue }
        }
        if ($key -eq 'cache') {
            & docker --host $engine image inspect --format '{{.Id}}' $tag *> $null
            if ($LASTEXITCODE) { Invoke-Engine pull $tag }
        } else {
            Invoke-Engine build --builder default --load --provenance=false --tag $tag $folders[$key]
        }
        $ids[$key] = Invoke-Engine image inspect --format '{{.Id}}' $tag
    }
    @{images=$ids} | ConvertTo-Json | Set-Content -LiteralPath '.local/images.tfvars.json' -Encoding utf8NoBOM
    if ($owned.Count -eq 5) {
        $stopped = @(Invoke-Engine ps -a --filter 'label=lab.stack=tfboard' --filter 'status=exited' --format '{{.Names}}')
        foreach ($n in $names) {
            if ($n -in $stopped) {
                Invoke-Engine start $n
                if ($n -eq 'tfboard-database') {
                    $deadline=(Get-Date).AddSeconds(80)
                    do {
                        Start-Sleep -Seconds 2
                        $ready = Invoke-Engine inspect --format '{{.State.Health.Status}}' $n
                    } while ($ready -ne 'healthy' -and (Get-Date) -lt $deadline)
                    if ($ready -ne 'healthy') { throw 'PostgreSQL no ha arrancado.' }
                }
            }
        }
    }
}
if (!(Test-Path '.local/images.tfvars.json')) { throw 'Ejecuta Iniciar primero.' }
$planPath = '../.local/demo.plan'
$planLines = Invoke-TerraformLocal plan '-var-file=../.local/images.tfvars.json' "-out=$planPath" -input=false -no-color
$plan = Invoke-TerraformLocal show -json $planPath | ConvertFrom-Json -Depth 100
Assert-LocalPlan $plan
$planLines | Where-Object { $_ -match '^Plan:|^No changes|^  # docker_' }
$changes = @($plan.resource_changes | Where-Object { $_.change.actions -notcontains 'no-op' })
if ($Action -eq 'Plan') {exit 0}
if ($changes.Count -gt 0) {
    if ($Action -eq 'Test') {throw 'Terraform detecta cambios pendientes.'}
    Invoke-TerraformLocal apply -input=false -no-color $planPath
}
Wait-LabHealth
if ($Action -eq 'Test') {
    $node = if ($IsWindows -and (Test-Path '.local/node-path.txt')) { (Get-Content '.local/node-path.txt' -Raw).Trim() } else { 'node' }
    & $node --test tests/board.test.mjs tests/infra.test.mjs
    if ($LASTEXITCODE) {throw 'Integration check failed.'}
}
Write-Host "Task Manager listo en $address"
Write-Host "Servicios y redes: $address/#servicios"

