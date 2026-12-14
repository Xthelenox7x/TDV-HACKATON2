# Guion de demostración y pruebas

## Recorrido recomendado (cuatro perfiles, 5–8 minutos)

1. **Cliente:** iniciar sesión, elegir Nuevo pedido, añadir un polo y un pantalón, personalizar material/acabado, distribuir tallas y colores, revisar importe y registrar datos ficticios de la empresa. Enviar solicitud de cotización.
2. **Planeamiento:** buscar solicitud, revisar especificaciones y emitir cotización. El cliente puede descargar el PDF y aprobarlo. Se genera P001 y F001-001 en una instalación nueva.
3. **Planeamiento:** abrir Liberar y seguir pedidos y liberar el pedido. Indicar fecha comprometida cuando corresponda.
4. **Supervisión:** abrir Asignar orden; elegir el pedido liberado, producto, operario, lote, máquina, objetivo en kg y fecha. Crear la orden.
5. **Operario:** consultar un procedimiento de Tintorería o solicitar el responsable. Crear una incidencia ficticia y recuperar su código. El menú ampliado de producción del operario está retirado por decisión del equipo.
6. **Supervisión:** abrir Gestión de incidencias, pasar el reporte a En revisión y posteriormente Cerrada con una nota. El autor consulta la solución. Los servicios de producción y validación conservados se verifican en las pruebas API.
7. **Cliente:** consultar estado del pedido y descargar factura simulada. Para preparar un despacho completo, validar órdenes de cada modelo y registrar las transiciones logísticas con observaciones.

## Matriz de pruebas automatizadas

| Caso | Esperado | Obtenido |
|---|---|---|
| Inicio de sesión y perfiles | Cuatro cuentas demo y restricciones de acceso | Correcto |
| Consulta de procedimientos | Sinónimos, referencias, área y matriz de responsables | Correcto |
| Incidencias y persistencia | Validación de formulario, propiedad y recuperación SQLite | Correcto |
| Validación supervisada | Transiciones, motivo de cierre e historial; conflicto por versión | Correcto |
| Producción tradicional | Rechaza avances fuera de rango y ajenos al área; avance secuencial | Correcto |
| Planeamiento | Actualización de fecha estimada e historial | Correcto |
| Bandeja comercial/producción | Separación de accesos, aceptación y numeración | Correcto |
| Catálogo y cotización | Variantes, descuentos, IGV, PDF, aprobación, precio histórico, permisos | Correcto |
| Operación integral | Liberación, asignación, inicio/pausa/reanudación, duplicados, calidad, mermas, materiales, fallas, marcación y validación | Correcto |
| Consultas y acceso | Consulta contextual del operario, cierre de sesión y restricción por rol | Correcto |
| Incidencias para todos | Los tres perfiles internos registran incidencias; Cliente recibe 403 y Supervisión revisa todas | Correcto |

Los casos se ejecutan mediante **npm test**, en una base SQLite aislada, y sus resultados se registran en [evidencias/pruebas.txt](evidencias/pruebas.txt). El archivo contiene la salida real del comando, no una reconstrucción manual. No equivale a certificación industrial ni prueba de carga. La revisión visual completa del sitio y el acceso con cuentas del jurado requieren una comprobación independiente.
