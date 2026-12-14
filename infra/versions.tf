terraform {
  required_version = ">= 1.9.0, < 2.0.0"

  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "= 4.7.0"
    }
  }
}

variable "engine" {
  description = "Only local Docker Desktop (Windows) or Docker Engine (Linux) sockets."
  type        = string
  default     = "npipe:////./pipe/dockerDesktopLinuxEngine"
  validation {
    condition     = contains(["npipe:////./pipe/dockerDesktopLinuxEngine", "unix:///var/run/docker.sock"], var.engine)
    error_message = "Use the local Linux engine only."
  }
}

provider "docker" {
  host = var.engine
}

