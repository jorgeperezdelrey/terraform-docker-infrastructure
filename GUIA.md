# Task Manager en tu ordenador

Este proyecto funciona en tu propio PC. No tienes que registrar ninguna tarjeta, contratar un servidor ni iniciar sesión en un proveedor de nube. Docker Desktop es [gratuito para uso personal](https://docs.docker.com/subscription-billing/desktop-license/). La primera instalación en otro equipo necesita Internet para descargar software e imágenes públicas.

[Diagrama de red](docs/architecture.svg) · [Ver las ejecuciones en Ubuntu](https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure/actions/workflows/verify.yml) · [Informe de Windows](docs/test-run.txt)

## 1. Prepara la demo

Instala [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) con contenedores Linux, [Terraform 1.9 o posterior](https://developer.hashicorp.com/terraform/install), [PowerShell 7.3 o posterior](https://github.com/PowerShell/PowerShell/releases) y [Node.js 22 o posterior](https://nodejs.org/) para las pruebas. Comprueba que `pwsh`, `terraform`, `docker` y `node` funcionan en tu terminal.

Si ya tienes la demo desplegada, utiliza la carpeta original. Para instalarla por primera vez, descarga el ZIP desde GitHub y extráelo o clona el repositorio con Git.

```powershell
git clone https://github.com/jorgemusin2005-droid/terraform-docker-infrastructure.git
cd terraform-docker-infrastructure
pwsh -NoProfile -File ./lab.ps1 -Action Up
```

Cuando termine el arranque, entra en [el tablero](http://127.0.0.1:18088/) y después en [Servicios](http://127.0.0.1:18088/#servicios). La dirección solo funciona en el ordenador donde corre Docker. El tablero inicial contiene 12 tareas ficticias. Crea una, cambia su prioridad y arrástrala de columna.

## 2. Usa los tres accesos de la carpeta original

| Archivo | Uso |
| --- | --- |
| **Iniciar.cmd** | Arranca el motor local si hace falta y prepara los cinco servicios. Cuando diga «Task Manager listo», abre el tablero. |
| **Comprobar.cmd** | Con la aplicación en marcha, valida Terraform y comprueba la red, los permisos, la caché y el ciclo de una tarea temporal. |
| **Parar.cmd** | Detiene únicamente los cinco contenedores de esta demo. Conserva tus tareas. |

Tras reiniciar Windows, pulsa **Iniciar.cmd**. No hace falta que Docker esté permanentemente encendido. Si el primer arranque tarda, espera a que se complete la descarga y el chequeo de salud.

## 3. Entiende el recorrido de una petición

1. Tu navegador entra por Nginx en el puerto 18088 de tu propio equipo. El servidor escucha en el puerto 8080 dentro del contenedor.
2. Nginx dirige `/` a React y `/api/` a la API de Node.js.
3. La API está conectada a dos redes. Es el único servicio web que puede hablar directamente con PostgreSQL y Redis.
4. PostgreSQL conserva las tareas en un volumen. Redis acelera las lecturas repetidas. Al editar una tarea, la aplicación cambia la revisión y las siguientes lecturas dejan de utilizar la versión anterior.
5. [Terraform](infra/main.tf) administra cinco contenedores, dos redes y un volumen. Puedes ver el [informe de pruebas](docs/test-run.txt).

**Prueba de persistencia.** Crea una tarea, para la demo, vuelve a iniciarla y comprueba que sigue allí. El volumen de PostgreSQL mantiene los datos entre arranques.

## 4. Qué comprobó la primera ejecución en Linux

Los cinco planes simulados pasaron en Windows. En Ubuntu, Terraform se detuvo al comprobar el proveedor Docker. Añadí la suma de comprobación del paquete de Linux sin cambiar de versión ni desactivar la verificación. El [análisis del fallo](docs/linux-provider-lock.md) enlaza el registro, la corrección y la repetición de la prueba.

En cada ejecución de integración, GitHub crea un entorno temporal, comprueba los cinco planes y ejecuta siete pruebas sobre los contenedores. Además, compara las 12 tareas de ejemplo antes y después de reiniciar todos los servicios.

## 5. Conserva y comparte el proyecto correctamente

- Mantén la carpeta original, incluidos `.local` y `infra/terraform.tfstate`. El estado indica qué recursos administra Terraform. Las contraseñas aleatorias se guardan en archivos privados de esta copia y se montan en modo de solo lectura.
- Para compartir el proyecto usa el enlace al repositorio. Excluye contraseñas, estados, planes, datos de PostgreSQL, rutas personales y programas instalados.
- No ejecutes una segunda copia en el mismo motor. Los nombres y el puerto son fijos. No borres el volumen ni uses `docker system prune` para parar la aplicación.
- Los datos son ficticios. La demo no tiene cuentas de usuario, así que evita guardar datos privados o abrirla a Internet.
- Para reconstruir tras editar código, ejecuta `pwsh -NoProfile -File ./lab.ps1 -Action Rebuild` desde la carpeta del proyecto. No se repite el SQL inicial de un volumen existente.
