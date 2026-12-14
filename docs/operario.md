# Portal operativo TDV — servicios y diseño para demostración

**Actualización de presentación:** el menú del Operario se simplificó a consultas de procedimientos, responsables e incidencias. Los servicios operativos y sus pruebas se conservan en el código para no perder los datos ni la integración existente, pero las pantallas ampliadas del operario ya no se ofrecen en el menú. Operario, Planeamiento y Supervisión pueden registrar incidencias propias; Supervisión las revisa y responde. El Cliente no tiene acceso.

## Arquitectura y decisión
Aplicación web HTML, CSS y módulos JavaScript, Worker server-side y base D1/SQLite local. Se mantienen las cuentas, pedidos comerciales, facturas, procedimientos y reportes existentes. Se agrega una capa operativa separada, con control de rol y área en el servidor. El pedido comercial aceptado se libera explícitamente por Planeamiento; Supervisión asigna una orden con lote, equipo, unidad y meta; el operario trabaja únicamente sus asignaciones. No se infieren equivalencias entre prendas y kilogramos.

## Archivos
- `drizzle/0004_piso.sql`: perfiles, asignaciones, registros, eventos, asistencia y fichas.
- `drizzle/0005_avisos_piso.sql`: avisos al registrar y actualizar incidencias.
- `seeds/0003_piso.sql`: perfil de Tintorería, ficha y orden de demostración.
- `worker/floor.mjs`: API, transiciones, autorización y persistencia.
- `worker/index.js`, `worker/data.mjs`, `worker/operations.mjs`, `worker/requests.mjs`: integración y separación de rutas comerciales y operativas.
- `web/index.html`, `web/app.mjs`, `web/styles.css`: menús, paneles, formularios, indicadores, filtros y cronómetro.
- `tests/floor.test.mjs`: recorrido entre los cuatro roles; `tests/demo.test.mjs`: regresión con las cuatro cuentas.

## Ejecución y pruebas
Node.js 24+, sin paquetes adicionales. Ejecutar `npm test`, después `npm run dev` y abrir la dirección mostrada. La base local se crea mediante migraciones; la publicación aplica las mismas migraciones en D1. No se reemplazan los datos de clientes.

## Flujo
1. Cliente realiza el pedido y Planeamiento lo acepta.
2. Planeamiento entra a Producción / Liberar y seguir pedidos.
3. Supervisión entra a Asignar orden, selecciona el pedido liberado y el operario del área.
4. Operario inicia, registra, pausa o reanuda. El reloj consulta marcas persistentes.
5. Operario envía a validación cuando alcanza la meta conforme; Supervisión revisa autocontrol de calidad y valida.
6. Si hay falla de maquinaria se registra una incidencia existente, y una detención o urgencia bloquea la orden. Supervisión debe cerrar la incidencia y autorizar el desbloqueo; el operario reanuda explícitamente.
7. Materiales: Supervisión coordina y documenta el estado; no realiza movimientos de inventario.

## Límites declarados
Datos ficticios; actualmente área real configurada en la demo: Tintorería. No hay roles reales de mantenimiento, almacén, recursos humanos ni control de calidad independiente; Supervisión coordina y revisa en esta demo. No existen recetas oficiales, integración con máquinas, inventario real, evidencia fotográfica persistente ni control de asistencia biométrico. Eficiencia por tiempo estándar requiere parámetros oficiales y no se inventa. No se permite borrar ni editar registros auditados. Los indicadores diarios usan fecha de Perú y unidad homogénea; tiempos mostrados como acumulados. Documentación y seguridad son demostrativas, y requieren validación oficial en planta.
