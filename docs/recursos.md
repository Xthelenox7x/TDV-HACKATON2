# Declaración de recursos preexistentes y herramientas de IA

| Recurso | Tipo y finalidad |
|---|---|
| ChatGPT / Codex (OpenAI) | Apoyo al diseño, generación y modificación del código de interfaz y servidor, solución de errores, elaboración de documentación y casos de prueba. La aplicación no llama a un servicio de IA generativa durante su ejecución. |
| ChatGPT Sites (OpenAI) | Plataforma de alojamiento, repositorio Git, ejecución Worker y despliegue de la aplicación. |
| Node.js 24, npm y node:sqlite | Runtime, ejecución local, construcción y pruebas automatizadas. |
| SQLite y D1 | Bases relacionales para persistir información, con SQLite local y D1 en el sitio. |
| HTML5, CSS y JavaScript | Implementación de la interfaz, iconos SVG propios, animaciones y componentes interactivos. |
| APIs web estándar | Sesiones firmadas con Web Crypto, peticiones HTTP JSON y generación/descarga de PDF. |
| Logotipo TDV y referencias visuales | Imagen y diseño suministrados en el contexto del reto; usados como identidad del prototipo. Los motivos textiles e ilustraciones de prendas se implementaron en SVG/CSS. |
| Esqueleto y código inicial del prototipo | Reutilización y ampliación de la aplicación TDV y su estructura original; se conservan módulos y migraciones existentes. |
| Documentación pública de Textil del Valle | Contexto industrial, no fuente de parámetros técnicos operativos. [Procesos](https://www.textildelvalle.pe/es/procesos/) y [Reporte de sostenibilidad 2024](https://www.textildelvalle.pe/es/wp-content/uploads/2025/05/TDV_Reporte_2024_ESP-final_vf.pdf). |
| Referencias comerciales públicas | Contexto de precios mayoristas de prendas en Perú, por ejemplo [CITEX](https://citex.com.pe/cotizador). Los precios y recargos de la aplicación son valores ficticios de demostración y no cotizaciones oficiales de TDV. |
| Graphviz | Renderizado de los diagramas de arquitectura, flujo y datos para la entrega del repositorio. |

No se ha incorporado una dependencia de terceros de npm. No se exportan datos reales del sitio, claves, tokens, credenciales personales ni contraseñas privadas. El uso de marca, datos y documentos se circunscribe a la demostración de la hackatón; no implica afiliación ni emisión oficial.
