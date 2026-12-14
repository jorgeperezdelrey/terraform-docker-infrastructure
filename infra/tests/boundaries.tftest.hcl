mock_provider "docker" {}

variables {
  images = {
    gateway    = "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    api        = "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    frontend   = "sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
    database   = "sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
    cache      = "sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
    probe      = "sha256:1111111111111111111111111111111111111111111111111111111111111111"
    prometheus = "sha256:2222222222222222222222222222222222222222222222222222222222222222"
    grafana    = "sha256:3333333333333333333333333333333333333333333333333333333333333333"
  }
}

run "single_local_entrypoint" {
  command = plan
  assert {
    condition = (
      one(docker_container.gateway.ports).ip == "127.0.0.1" &&
      one(docker_container.gateway.ports).external == 18088 &&
      alltrue([for c in [docker_container.api, docker_container.frontend, docker_container.database, docker_container.cache] : length(c.ports) == 0])
    )
    error_message = "Nginx must be the only entrypoint to the application."
  }
}

run "private_data_plane" {
  command = plan
  assert {
    condition = (
      docker_network.data.internal &&
      one(docker_container.database.networks_advanced).name == docker_network.data.name &&
      one(docker_container.cache.networks_advanced).name == docker_network.data.name &&
      one(docker_container.gateway.networks_advanced).name == docker_network.web.name &&
      one(docker_container.frontend.networks_advanced).name == docker_network.web.name &&
      toset([for network in docker_container.api.networks_advanced : network.name]) == toset([docker_network.data.name, docker_network.web.name])
    )
    error_message = "Only the API should connect the two networks."
  }
}

run "secret_delivery" {
  command = plan
  assert {
    condition = (
      one(docker_container.api.mounts).target == "/run/secrets/db-password" &&
      one(docker_container.api.mounts).read_only &&
      !anytrue([for line in concat(tolist(docker_container.database.env), tolist(docker_container.api.env)) : startswith(line, "POSTGRES_PASSWORD=")]) &&
      docker_container.api.user == "node" && docker_container.api.read_only
    )
    error_message = "Use read-only files, a read-only API filesystem and a non-root process."
  }
}

run "reject_remote_engine" {
  command = plan
  variables {
    engine = "tcp://example.invalid:2375"
  }
  expect_failures = [var.engine]
}

run "reject_mutable_tag" {
  command = plan
  variables {
    images = {
      gateway    = "nginx:latest"
      api        = "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
      frontend   = "sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
      database   = "sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
      cache      = "sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
      probe      = "sha256:1111111111111111111111111111111111111111111111111111111111111111"
      prometheus = "sha256:2222222222222222222222222222222222222222222222222222222222222222"
      grafana    = "sha256:3333333333333333333333333333333333333333333333333333333333333333"
    }
  }
  expect_failures = [var.images]
}

run "telemetry_isolation" {
  command = plan
  assert {
    condition = (
      docker_network.monitor.internal &&
      toset([for net in docker_container.prometheus.networks_advanced : net.name]) == toset([docker_network.monitor.name, docker_network.console.name]) &&
      toset([for net in docker_container.grafana.networks_advanced : net.name]) == toset([docker_network.monitor.name, docker_network.console.name]) &&
      toset([for net in docker_container.probe.networks_advanced : net.name]) == toset([docker_network.web.name, docker_network.monitor.name]) &&
      length(docker_container.probe.ports) == 0 &&
      docker_container.probe.read_only && docker_container.probe.user == "node" &&
      one(docker_container.grafana.mounts).read_only
    )
    error_message = "Monitoring must stay off the data bridge. Only the probe joins the web bridge."
  }
}

run "loopback_dashboards" {
  command = plan
  assert {
    condition = (
      one(docker_container.grafana.ports).ip == "127.0.0.1" &&
      one(docker_container.grafana.ports).external == 13000 &&
      one(docker_container.prometheus.ports).ip == "127.0.0.1" &&
      one(docker_container.prometheus.ports).external == 19090
    )
    error_message = "Grafana and Prometheus must only publish on loopback."
  }
}

