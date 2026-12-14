# TDV · Asistente operativo y gestión de pedidos

**Hackatón UAI — categoría Web Developer**  
Prototipo empresarial de demostración para Textil del Valle (TDV).

## 1. Problema y propuesta

El personal de planta necesita encontrar procedimientos vigentes, identificar responsables y registrar incidencias sin perder trazabilidad. A la vez, las solicitudes comerciales deben llegar a Planeamiento, convertirse en órdenes de trabajo y mostrar avances verificables. La solución centraliza estas tareas en una aplicación web con perfiles separados y una base de datos persistente.

La propuesta es un prototipo funcional de hackatón. Los clientes, credenciales, precios, lotes, parámetros y documentos operativos son de demostración; no son documentación oficial de TDV ni representan una integración con su ERP. Las facturas y cotizaciones se identifican como simuladas y sin validez tributaria.

## 2. Enlaces de entrega

- **Aplicación alojada:** https://tdv-portal-clientes.dynamicinn10.chatgpt.site
- **Repositorio Git:** https://git.chatgpt-team.site/a18e39c9-e12e-4277-a9e3-4abf0ada8f52/appgprj_6b2046f67a9c8191bd6185ff240f17bf.git
- **Rama:** `main`. El SHA exacto a evaluar se indica en el manifiesto de entrega incluido en el ZIP.

El repositorio y el sitio están sujetos a los permisos del espacio de trabajo. El propietario debe comprobar el acceso de lectura de las cuentas del jurado comunicadas por la organización. Si el jurado no dispone de acceso al sitio, el ZIP permite ejecutar la aplicación completa en su propia computadora.

## 3. Funcionalidades implementadas

| Perfil | Funciones |
| --- | --- |
| Cliente | Configurador de pedidos en seis etapas; catálogo de prendas; materiales, acabados y variantes; matriz de tallas y colores; cotizaciones y facturas PDF simuladas; aprobación y seguimiento de pedidos; adjuntos limitados. El cliente no tiene acceso al módulo de incidencias. |
| Planeamiento | Revisión comercial, contrapropuestas, emisión de cotizaciones, precios y descuentos, liberación de pedidos confirmados, consulta de progreso, fechas comprometidas y seguimiento logístico; registro y consulta de incidencias propias. |
| Supervisor | Asignación de órdenes de trabajo, control del avance, revisión de calidad, registro y gestión de incidencias de los perfiles internos, atención de materiales, validación de producción y autorización de desbloqueo. |
| Operario | Asistente de piso, consultas de procedimientos y responsables, preguntas contextuales y registro/seguimiento de incidencias propias. El menú ampliado de operario se retiró a solicitud del equipo; los servicios y datos operativos anteriores se conservan. |

La lógica del servidor valida el rol, el área y la propiedad de los datos. Un cliente no puede consultar pedidos ajenos; el operario no recibe precios ni facturas. No se genera un pedido comercial confirmado hasta la aceptación de la cotización en el flujo nuevo.

## 4. Requisitos técnicos

- Node.js **24 o superior**, con npm incluido.
- Navegador moderno (Chrome, Edge o Firefox).
- No se requieren dependencias de npm externas ni API de IA.
- Para clonar desde el repositorio: Git y permisos de lectura. Con el ZIP no es necesario Git.

**Tecnologías:** HTML5, CSS, JavaScript ES Modules; servidor Worker con API HTTP JSON; persistencia D1 en el despliegue y SQLite mediante `node:sqlite` en ejecución local. PDF generado por el servidor, sin dependencias externas.

## 5. Instalación y ejecución local

### Desde el ZIP

1. Descomprimir el archivo.
2. Abrir la carpeta `TDV_Entrega_Hackaton` en Visual Studio Code o en una terminal.
3. Verificar la versión e iniciar:

```bash
node --version
npm test
npm run dev
```

4. Abrir **http://127.0.0.1:4173**. Si se cambia el puerto, usar la dirección que imprime la terminal.

No es necesario ejecutar `npm install`: el proyecto no declara paquetes externos. `npm run dev` construye los archivos de distribución e inicia el servidor. La primera ejecución crea la base de datos local; al iniciar sesión se cargan los datos de prueba. Para detener el servidor, presionar Ctrl+C.

### Desde Git

Con las credenciales de lectura autorizadas por la organización:

```bash
git clone https://git.chatgpt-team.site/a18e39c9-e12e-4277-a9e3-4abf0ada8f52/appgprj_6b2046f67a9c8191bd6185ff240f17bf.git tdv-demo
cd tdv-demo
git checkout <SHA_DEL_MANIFIESTO>
npm test
npm run dev
```

Reemplazar `<SHA_DEL_MANIFIESTO>` por el commit informado en el archivo de entrega.

### Base de datos y configuración

- `drizzle/`: migraciones SQL numeradas, aplicadas en orden automáticamente.
- `seeds/`: datos ficticios de catálogo, perfiles, procedimientos, órdenes y fichas.
- `scripts/local-db.mjs`: adaptador SQLite con transacciones y migraciones.
- `scripts/dev.mjs`: servidor local; crea `tdv-local.sqlite` y genera una clave de sesión aleatoria.
- `.openai/hosting.json`: configuración del Worker y vinculación de D1 (`DB`).
- `.env.example`: parámetros de ejemplo, sin secretos reales. El proyecto no carga automáticamente archivos .env; las variables se pueden establecer en la terminal antes de ejecutar.

Para una base de prueba nueva sin afectar la anterior:

**PowerShell (Windows):**
```powershell
$env:TDV_DB_PATH = "tdv-jurado.sqlite"
$env:PORT = "4173"
npm run dev
```

**Bash (Linux/macOS):**
```bash
TDV_DB_PATH=tdv-jurado.sqlite PORT=4173 npm run dev
```

No se incluye una copia de la base de datos de producción, sesiones, secretos, tokens de Git ni contraseñas personales. Las migraciones conservan el historial de cambios de esquema; la limpieza dirigida del pedido ficticio P001 está limitada al registro específico y no afecta una instalación nueva.

## 6. Cuentas de evaluación

Credenciales creadas para la demostración. No son credenciales personales ni oficiales de Textil del Valle.

| Rol | Usuario | Contraseña de prueba | Área |
| --- | --- | --- | --- |
| Cliente | `cliente` | `Cliente-demo` | Empresa cliente |
| Planeamiento | `planeamiento` | `Planeamiento-demo` | Gestión comercial y planeamiento |
| Supervisor | `supervisor` | `Supervisor-demo` | Tintorería |
| Operario | `operario` | `Operario-demo` | Tintorería |

El inicio dispone de accesos de demostración. En la versión publicada, las cuentas se configuran mediante la variable secreta `DEMO_AUTH`. El arranque local genera la clave de firma automáticamente; no hace falta proporcionar una clave de producción. Las cuentas compartidas de la demo no son apropiadas para despliegues reales; se requerirían identidades individuales, permisos y controles específicos.

## 7. Diseño, modelos y evidencia

- [Arquitectura y modelo de datos](docs/diseno.md).
- [Diagramas renderizados](docs/diagramas/).
- [Guion de demostración y matriz de pruebas](docs/demo.md).
- [Documentación del portal operativo](docs/operario.md).
- [Documentación del configurador comercial](docs/catalogo.md).
- [Declaración de recursos y uso de IA](docs/recursos.md).
- [Registro de pruebas automatizadas](docs/evidencias/pruebas.txt).
- `tests/`: casos reproducibles en SQLite aislada.

Ejecutar `npm test` para reproducir los casos. Los tests crean bases de prueba nuevas y no acceden a la base alojada.

## 8. Estructura del repositorio

```text
web/        Interfaz, estilos, símbolos y recursos visuales
worker/     API, autenticación, consultas, catálogo, facturación y operación
drizzle/    Migraciones y restricciones de base de datos
seeds/      Datos ficticios iniciales
scripts/    Construcción, adaptador SQLite y servidor local
tests/      Casos automatizados de catálogo, permisos, pedidos y producción
docs/       Diseño, modelos, evidencia, guion y declaración de recursos
.openai/    Configuración de publicación en Sites
```

## 9. Alcance y limitaciones

- El cálculo de precios, descuentos e impuestos es referencial para operaciones nacionales de la demostración. Exportaciones y configuraciones sin precio definido requieren cotización personalizada.
- La aceptación produce documentos simulados, no comprobantes electrónicos SUNAT. La aplicación tampoco registra pagos ni realiza movimientos reales de inventario.
- La importación de matrices admite contenido copiado de Excel o CSV, no lectura directa de archivos XLSX.
- Los borradores se conservan durante la navegación del configurador; se persisten al enviar la solicitud.
- El asistente utiliza consultas autorizadas y coincidencias de palabras/sinónimos; no es un modelo de IA generativa en ejecución.
- Las fichas y procedimientos de demostración no reemplazan la documentación oficial, el control de calidad ni la autorización industrial. No se conecta a maquinaria.
- La gestión demo se concentra en Tintorería. Mantenimiento, Almacén y Calidad independientes, trazabilidad por todas las áreas, integración fiscal y autenticación corporativa quedan para una versión de producción.

## 10. Evaluación

Para mostrar el recorrido completo, seguir el guion en `docs/demo.md`. Los datos de prueba de clientes deben ser inventados. La verificación del acceso de las cuentas del jurado se realiza con las identidades que comunique la organización y nunca compartiendo una contraseña personal.
