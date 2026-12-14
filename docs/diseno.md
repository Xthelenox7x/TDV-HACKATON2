# Diseño, arquitectura y datos

## Arquitectura

![Arquitectura de la aplicación](diagramas/arquitectura.svg)

El navegador consume una API JSON. El Worker centraliza autenticación HMAC, consultas y validación de permisos. Los módulos comerciales calculan importes en el servidor y conservan snapshots de cotización. Los módulos operativos protegen las asignaciones y registros por cuenta, rol y área. La misma API puede ejecutarse con D1 en Sites o SQLite local. La construcción genera un único Worker en `dist/server/index.js`.

## Flujo del pedido

![Flujo empresarial](diagramas/flujo.svg)

El pedido comercial confirmado se libera explícitamente y Supervisión asigna trabajo. El operario no recibe información financiera. Las transiciones de órdenes tienen validaciones, registro temporal y control de concurrencia; el seguimiento de despacho y entrega requiere confirmación.

## Modelo de datos

![Modelo comercial](diagramas/datos-comercial.svg)

![Modelo operativo](diagramas/datos-operativo.svg)

Las entidades principales se almacenan en 24 tablas. `commercial_requests` almacena variantes y configuración en instantáneas JSON con precios históricos. `quote_documents` versiona cotizaciones; `commercial_events` registra cambios. `work_assignments` vincula pedidos con el operario y supervisor; `floor_records` guarda producción, calidad, mermas, maquinaria y materiales; `floor_events` registra eventos/notificaciones. `orders` y `order_stages` conservan el flujo original de demostración. `incidents` y `change_history` registran incidencias y su historial. `seed_runs` evita reaplicar cargas iniciales.

Las claves foráneas están declaradas en las migraciones. El historial de cambios de incidencias y etapas se genera mediante disparadores. Las cotizaciones y órdenes mantienen versiones para evitar actualizaciones desfasadas. El servidor comprueba la sesión, el rol y las relaciones de propiedad.

Los archivos DOT de los diagramas están incluidos en `docs/diagramas/` y se pueden regenerar con Graphviz mediante `dot -Tsvg archivo.dot -o archivo.svg`.
