mock_provider "docker" {}

variables {
  images = {
    gateway  = "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    api      = "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    frontend = "sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
    database = "sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
    cache    = "sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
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
    error_message = "The proxy must be the only published service and must use loopback."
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
      gateway  = "nginx:latest"
      api      = "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
      frontend = "sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
      database = "sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
      cache    = "sha256:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
    }
  }
  expect_failures = [var.images]
}

