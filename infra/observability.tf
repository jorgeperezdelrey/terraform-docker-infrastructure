# The probe can reach the HTTP endpoints, never the data network.
resource "docker_network" "monitor" {
  name     = "tfboard-monitor"
  driver   = "bridge"
  internal = true
}

# Docker Desktop needs a non-internal bridge for publishing loopback ports.
# This bridge is dedicated to the two consoles, separate from the app.
resource "docker_network" "console" {
  name   = "tfboard-console"
  driver = "bridge"
}

resource "docker_volume" "metrics" {
  name = "tfboard-metrics"
}

resource "docker_volume" "grafana" {
  name = "tfboard-grafana-data"
}

resource "docker_container" "probe" {
  name        = "tfboard-probe"
  image       = var.images.probe
  memory      = 96
  memory_swap = 192
  user        = "node"
  read_only   = true
  wait        = true
  labels {
    label = "lab.stack"
    value = local.project
  }
  networks_advanced {
    name = docker_network.web.name
  }
  networks_advanced {
    name    = docker_network.monitor.name
    aliases = ["probe"]
  }
  healthcheck {
    test     = ["CMD", "node", "-e", "fetch('http://127.0.0.1:9108/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
    interval = "10s"
    timeout  = "4s"
    retries  = 5
  }
}

resource "docker_container" "prometheus" {
  name           = "tfboard-prometheus"
  image          = var.images.prometheus
  memory         = 384
  memory_swap    = 768
  wait           = true
  wait_timeout   = 100
  remove_volumes = false
  command = [
    "--config.file=/etc/prometheus/prometheus.yml",
    "--storage.tsdb.path=/prometheus",
    "--storage.tsdb.retention.time=48h",
    "--storage.tsdb.retention.size=256MB",
    "--query.max-concurrency=6"
  ]
  labels {
    label = "lab.stack"
    value = local.project
  }
  networks_advanced {
    name    = docker_network.monitor.name
    aliases = ["prometheus"]
  }
  networks_advanced {
    name = docker_network.console.name
  }
  ports {
    ip       = "127.0.0.1"
    internal = 9090
    external = 19090
  }
  volumes {
    volume_name    = docker_volume.metrics.name
    container_path = "/prometheus"
  }
  healthcheck {
    test     = ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:9090/-/ready"]
    interval = "5s"
    timeout  = "3s"
    retries  = 10
  }
  depends_on = [docker_container.probe]
}

resource "docker_container" "grafana" {
  name           = "tfboard-grafana"
  image          = var.images.grafana
  memory         = 512
  memory_swap    = 1024
  wait           = true
  wait_timeout   = 150
  remove_volumes = false
  env = [
    "GF_AUTH_ANONYMOUS_ENABLED=true",
    "GF_AUTH_ANONYMOUS_ORG_ROLE=Viewer",
    "GF_AUTH_DISABLE_LOGIN_FORM=true",
    "GF_USERS_DEFAULT_LANGUAGE=es-ES",
    "GF_USERS_DEFAULT_THEME=dark",
    "GF_USERS_ALLOW_SIGN_UP=false",
    "GF_USERS_ALLOW_ORG_CREATE=false",
    "GF_SECURITY_ADMIN_PASSWORD__FILE=/run/secrets/grafana-admin",
    "GF_ANALYTICS_REPORTING_ENABLED=false",
    "GF_ANALYTICS_CHECK_FOR_UPDATES=false",
    "GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES=false",
    "GF_PLUGINS_PREINSTALL_DISABLED=true",
    "GF_PLUGINS_PUBLIC_KEY_RETRIEVAL_DISABLED=true",
    "GF_NEWS_NEWS_FEED_ENABLED=false",
    "GF_SECURITY_DISABLE_GRAVATAR=true",
    "GF_DASHBOARDS_DEFAULT_HOME_DASHBOARD_PATH=/opt/tfboard/dashboard.json",
    "GF_DASHBOARDS_MIN_REFRESH_INTERVAL=5s",
    "GF_UNIFIED_ALERTING_ENABLED=false"
  ]
  labels {
    label = "lab.stack"
    value = local.project
  }
  networks_advanced {
    name    = docker_network.monitor.name
    aliases = ["grafana"]
  }
  networks_advanced {
    name = docker_network.console.name
  }
  ports {
    ip       = "127.0.0.1"
    internal = 3000
    external = 13000
  }
  volumes {
    volume_name    = docker_volume.grafana.name
    container_path = "/var/lib/grafana"
  }
  mounts {
    type      = "bind"
    source    = abspath("${path.module}/../.local/grafana-admin")
    target    = "/run/secrets/grafana-admin"
    read_only = true
  }
  healthcheck {
    test         = ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/api/health"]
    interval     = "5s"
    timeout      = "4s"
    start_period = "20s"
    retries      = 15
  }
  depends_on = [docker_container.prometheus]
}

output "grafana_url" {
  value = "http://127.0.0.1:13000/d/tfboard/task-manager-salud-de-los-servicios"
}

output "prometheus_url" {
  value = "http://127.0.0.1:19090/targets"
}
