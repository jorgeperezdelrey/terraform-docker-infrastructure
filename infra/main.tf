# Images are built on the local engine before planning. Only immutable image IDs
# and paths to the secret files cross the Terraform boundary.
variable "images" {
  type = object({
    gateway    = string
    frontend   = string
    api        = string
    database   = string
    cache      = string
    probe      = string
    prometheus = string
    grafana    = string
  })
  validation {
    condition     = alltrue([for id in values(var.images) : can(regex("^sha256:[a-f0-9]{64}$", id))])
    error_message = "Use the IDs of locally built images."
  }
}

locals {
  db_file    = abspath("${path.module}/../.local/db-password")
  admin_file = abspath("${path.module}/../.local/db-admin")
  port       = 18088
  project    = "tfboard"
}

resource "docker_network" "web" {
  name   = "tfboard-web"
  driver = "bridge"
}

resource "docker_network" "data" {
  name     = "tfboard-data"
  driver   = "bridge"
  internal = true
}

resource "docker_volume" "db" {
  name = "tfboard-postgres"
  lifecycle {
    prevent_destroy = true
  }
}

resource "docker_container" "database" {
  name           = "tfboard-database"
  image          = var.images.database
  memory         = 384
  memory_swap    = 768
  wait           = true
  wait_timeout   = 100
  stop_timeout   = 20
  remove_volumes = false
  env = [
    "POSTGRES_USER=postgres",
    "POSTGRES_DB=tasks",
    "POSTGRES_PASSWORD_FILE=/run/secrets/db-admin",
    "POSTGRES_INITDB_ARGS=--auth-host=scram-sha-256"
  ]
  labels {
    label = "lab.stack"
    value = local.project
  }
  networks_advanced {
    name    = docker_network.data.name
    aliases = ["database"]
  }
  volumes {
    volume_name    = docker_volume.db.name
    container_path = "/var/lib/postgresql/data"
  }
  mounts {
    type      = "bind"
    source    = local.admin_file
    target    = "/run/secrets/db-admin"
    read_only = true
  }
  mounts {
    type      = "bind"
    source    = local.db_file
    target    = "/run/secrets/db-password"
    read_only = true
  }
  healthcheck {
    test         = ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "tasks"]
    interval     = "5s"
    timeout      = "3s"
    start_period = "8s"
    retries      = 12
  }
}

resource "docker_container" "cache" {
  name        = "tfboard-cache"
  image       = var.images.cache
  memory      = 128
  memory_swap = 256
  wait        = true
  user        = "redis"
  command     = ["sh", "-c", "exec redis-server --save '' --appendonly no --maxmemory 64mb --maxmemory-policy allkeys-lru"]
  labels {
    label = "lab.stack"
    value = local.project
  }
  networks_advanced {
    name    = docker_network.data.name
    aliases = ["cache"]
  }
  healthcheck {
    test     = ["CMD", "redis-cli", "ping"]
    interval = "5s"
    timeout  = "3s"
    retries  = 12
  }
}

resource "docker_container" "api" {
  name         = "tfboard-api"
  image        = var.images.api
  memory       = 256
  memory_swap  = 512
  wait         = true
  wait_timeout = 90
  read_only    = true
  user         = "node"
  env = [
    "NODE_ENV=production", "PORT=3000", "POSTGRES_HOST=database",
    "POSTGRES_DB=tasks", "POSTGRES_USER=board_api", "REDIS_HOST=cache"
  ]
  labels {
    label = "lab.stack"
    value = local.project
  }
  mounts {
    type      = "bind"
    source    = local.db_file
    target    = "/run/secrets/db-password"
    read_only = true
  }
  networks_advanced {
    name    = docker_network.web.name
    aliases = ["backend-api"]
  }
  networks_advanced {
    name = docker_network.data.name
  }
  healthcheck {
    test     = ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>r.json()).then(h=>process.exit(h.api&&h.postgres&&h.redis?0:1)).catch(()=>process.exit(1))"]
    interval = "10s"
    timeout  = "5s"
    retries  = 6
  }
  depends_on = [docker_container.database, docker_container.cache]
}

resource "docker_container" "frontend" {
  name        = "tfboard-frontend"
  image       = var.images.frontend
  memory      = 96
  memory_swap = 192
  wait        = true
  labels {
    label = "lab.stack"
    value = local.project
  }
  networks_advanced {
    name    = docker_network.web.name
    aliases = ["frontend"]
  }
  healthcheck {
    test     = ["CMD", "wget", "-q", "--spider", "http://127.0.0.1:8080/"]
    interval = "5s"
    timeout  = "3s"
    retries  = 8
  }
}

resource "docker_container" "gateway" {
  name        = "tfboard-gateway"
  image       = var.images.gateway
  memory      = 96
  memory_swap = 192
  wait        = true
  labels {
    label = "lab.stack"
    value = local.project
  }
  networks_advanced {
    name = docker_network.web.name
  }
  ports {
    ip       = "127.0.0.1"
    internal = 8080
    external = local.port
  }
  healthcheck {
    test     = ["CMD", "wget", "-q", "--spider", "http://127.0.0.1:8080/healthz"]
    interval = "5s"
    timeout  = "3s"
    retries  = 8
  }
  depends_on = [docker_container.api, docker_container.frontend]
}

output "board_url" {
  value = "http://127.0.0.1:${local.port}"
}

