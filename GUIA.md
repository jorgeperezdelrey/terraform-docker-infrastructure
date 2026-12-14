# Task Manager con Prometheus y Grafana

Todo funciona en el ordenador donde corre Docker. El laboratorio consume memoria, CPU y disco locales. No pide tarjeta, cuenta de nube ni suscripción de monitorización. La primera instalación descarga imágenes públicas, dependencias y el proveedor de Terraform.

[Captura de Grafana](docs/grafana.png) · [Informe de pruebas](docs/test-run.txt) · [Red de la aplicación](docs/architecture.svg)

## 1. Inicia el laboratorio

Instala [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) con contenedores Linux, [Terraform 1.9 o posterior](https://developer.hashicorp.com/terraform/install), [PowerShell 7.3 o posterior](https://github.com/PowerShell/PowerShell/releases) y [Node.js 22 o posterior](https://nodejs.org/) para las pruebas. Comprueba que `pwsh`, `terraform`, `docker` y `node` funcionan en tu terminal.

Si ya tienes el laboratorio en marcha, abre su carpeta original. Para instalarlo por primera vez, extrae el ZIP en una carpeta y abre una terminal donde se encuentra `lab.ps1`.

| Acceso de Windows | Comando equivalente en PowerShell | Función |
| --- | --- | --- |
| **Iniciar.cmd** | `pwsh -NoProfile -File ./lab.ps1 -Action Up` | Arranca el laboratorio y espera a que el panel y los servicios respondan. |
| **Comprobar.cmd** | `pwsh -NoProfile -File ./lab.ps1 -Action Test` | Ejecuta las 20 pruebas y comprueba que Terraform no proponga cambios. Crea y borra una tarea temporal. |
| **Parar.cmd** | `pwsh -NoProfile -File ./lab.ps1 -Action Stop` | Detiene los ocho contenedores del laboratorio. Conserva los tres volúmenes y el estado. |

Tras reiniciar Windows, pulsa **Iniciar.cmd**. Los accesos locales estarán disponibles cuando aparezca «Task Manager listo».

## 2. Explora el panel en tres minutos

1. Abre el [tablero](http://127.0.0.1:18088/) y entra en [Servicios](http://127.0.0.1:18088/#servicios). La vista comprueba los cinco servicios cada 30 segundos y enlaza las dos consolas.
2. En [Grafana](http://127.0.0.1:13000/d/tfboard/task-manager-salud-de-los-servicios), comprueba que aparezca **5/5**. El panel se configura al arrancar. Se puede consultar sin contraseña en modo de solo lectura.
3. En [Destinos de Prometheus](http://127.0.0.1:19090/targets), comprueba que los tres destinos estén en estado **UP**. Son la sonda de la aplicación, Grafana y el propio Prometheus.
4. Abre las [alertas locales](http://127.0.0.1:19090/alerts). Con todos los servicios sanos, las cuatro reglas deben aparecer inactivas. No se envían correos ni avisos externos.

![Estado de los cinco servicios y gráfica de tiempos de respuesta](docs/grafana-healthy.png)

### Cómo leer una incidencia

En esta [captura durante la actualización de React](docs/grafana.png), el historial marca en rojo un sondeo fallido. La disponibilidad de la portada bajó al **98,3 %** para esa ventana de cinco minutos. El siguiente sondeo funcionó. Por eso se ven cinco servicios activos y cero alertas disparadas.

- **Disponibilidad web** indica el porcentaje de comprobaciones correctas de la portada a través de Nginx entre las muestras recogidas durante los últimos cinco minutos.
- **Latencia p95** indica el tiempo que no superó aproximadamente el 95 % de los sondeos correctos de la portada. Las peticiones se hacen desde Docker. La prueba comprueba el HTML, sin ejecutar React en un navegador.
- **Historial** muestra en verde un servicio operativo, en rojo un fallo y en naranja una dependencia sin verificar. Si la API deja de responder, se desconoce el estado de PostgreSQL y Redis. Los huecos indican ausencia de mediciones.

### Cuándo se activa cada alerta

| Regla | Condición mantenida |
| --- | --- |
| `ServicioCaido` | Un servicio devuelve un fallo confirmado durante 15 s. |
| `SinSonda` | Prometheus pierde la sonda durante 15 s. |
| `TableroInaccesible` | Nginx deja de entregar la portada correcta durante 15 s. |
| `GrafanaInaccesible` | Prometheus no puede consultar las métricas de Grafana durante 30 s. |

Prometheus recoge y evalúa cada 5 segundos. El tiempo desde el fallo depende de cuándo llegue el siguiente sondeo. **Comprobar.cmd** usa [series de prueba independientes](tests/rules.test.yml) para validar la espera, la activación y la recuperación sin apagar servicios ni escribir datos de prueba en el historial. Si se apaga el ordenador o se detiene Prometheus, se interrumpe la vigilancia.

## 3. Entiende la arquitectura

[Terraform](infra/main.tf) despliega la aplicación. La [configuración de monitorización](infra/observability.tf) añade la sonda, Prometheus y Grafana. En total hay ocho contenedores, cuatro redes y tres volúmenes.

- **Red web**. Nginx envía la portada a React y las llamadas a `/api/` a Node.js. La sonda comprueba destinos HTTP fijos sin leer tareas.
- **Red interna de datos**. Solo la API accede a PostgreSQL y Redis. El estado se obtiene mediante `SELECT 1` y `PING`. La sonda no recibe credenciales ni acceso al motor de Docker.
- **Red interna de monitorización**. Prometheus consulta la sonda y Grafana obtiene las métricas de Prometheus.
- **Red de consolas**. Permite abrir Grafana y Prometheus desde el equipo. Los puertos 18088, 13000 y 19090 solo se publican en `127.0.0.1`.

PostgreSQL conserva las tareas. Grafana y Prometheus guardan sus datos en volúmenes separados. Prometheus aplica una retención de 48 horas o 256 MB de muestras, según qué límite se alcance primero. El registro de escritura y los datos activos pueden ocupar espacio adicional.

## 4. Conserva los datos

- Usa siempre la misma carpeta para gestionar una instalación. Los nombres de los contenedores y los puertos son fijos.
- Guarda `.local/`, los planes y `infra/terraform.tfstate` en privado. Las contraseñas aleatorias se montan como archivos de solo lectura. Comparte únicamente la copia limpia del proyecto.
- Usa **Parar.cmd** para liberar memoria. Conserva los volúmenes y evita las limpiezas globales de Docker.
- Después de modificar los archivos de las imágenes, usa `pwsh -NoProfile -File ./lab.ps1 -Action Rebuild`. Puede reemplazar contenedores. El SQL inicial solo se ejecuta en un volumen vacío.
- Cualquier usuario del equipo que acceda a estos puertos puede editar las tareas o consultar las métricas. Usa datos ficticios y mantén el laboratorio en local.

El [informe de Windows](docs/test-run.txt) documenta esta versión. El [análisis del primer despliegue en Linux](docs/linux-provider-lock.md) explica cómo se corrigió la comprobación del proveedor de la aplicación original.
