# NODALTRA Network OS — Modelo operativo de la red de Querétaro

## Propósito

Construir la infraestructura de relaciones que permita a productores pequeños y medianos acceder a recursos, asesoría, servicios, organizaciones, proveedores, oportunidades de mercado y, posteriormente, una red de acopio y distribución en los 18 municipios de Querétaro.

La red no depende de que cada participante tenga una empresa formal, un gran volumen o una cuenta digital sofisticada. La incorporación puede ser asistida por un operador y la información debe poder completarse de manera progresiva.

## Grupos que la red incorpora

- Oferta productiva: agricultura, ganadería, producción mixta, apicultura, acuicultura y transformación primaria.
- Organización comunitaria: ejidos, cooperativas, asociaciones y grupos de productores.
- Servicios de campo: agronomía, veterinaria, sanidad, asistencia técnica, capacitación y mano de obra.
- Recursos: agua, riego, insumos, semillas, alimento, maquinaria, equipos y financiamiento.
- Infraestructura: almacenamiento, centros de acopio, laboratorios, empaque, procesamiento y cadena fría.
- Logística: transportistas, operadores, rutas, almacenaje y distribución.
- Ecosistema: instituciones, universidades, centros de investigación y proveedores de servicios.
- Demanda: compradores, mayoristas, industrias, procesadores y distribuidores.

## Zonas de operación inicial

La zonificación siguiente sirve para organizar el despliegue operativo de NODALTRA; es una agrupación inicial de trabajo y no sustituye la cobertura oficial de dependencias.

| Zona operativa | Municipios |
|---|---|
| Querétaro | Querétaro, Corregidora, Huimilpan, El Marqués |
| San Juan del Río | San Juan del Río, Pedro Escobedo, Amealco de Bonfil, Tequisquiapan |
| Cadereyta | Cadereyta de Montes, Colón, Ezequiel Montes, Peñamiller, San Joaquín, Tolimán |
| Jalpan | Jalpan de Serra, Arroyo Seco, Landa de Matamoros, Pinal de Amoles |

## Ciclo automatizado de incorporación

1. Captura directa o asistida: participante, municipio, localidad, actividad, productos, escala y canal de contacto.
2. Procedencia: registro directo, autorregistro, referido, directorio público revisado o importación operativa.
3. Perfil privado por defecto: los datos de contacto se guardan en una tabla separada de la ficha pública.
4. Tarea automática: se crea una actividad para validar el perfil y realizar el primer contacto.
5. Revisión humana: el equipo puede adjuntar una fuente HTTPS y confirmar revisión antes de marcar el perfil como verificado.
6. Compartición voluntaria: el perfil y los datos de contacto tienen controles independientes. La API exige consentimiento explícito para publicar.
7. Relación: una conexión guarda participantes, tipo, estado y notas; crea una tarea de seguimiento.
8. Aprendizaje de red: las necesidades y capacidades que se comparten se pueden cruzar por categoría, producto y cobertura geográfica.

## Necesidades y capacidades

Las categorías cubren producción, insumos, maquinaria, asistencia técnica, veterinaria, almacenamiento, empaque, transformación, transporte, financiamiento, acceso a mercado, agua y riego, mano de obra y capacitación.

Una coincidencia se interpreta como una oportunidad para contactar, no como disponibilidad, garantía de calidad, precio acordado o compromiso de suministro. El sistema diferencia capacidad suficiente, parcial y no confirmada cuando existen cantidades registradas.

## Pipeline de relaciones

Estados permitidos:
- Prospecto: identificado, aún no contactado.
- Contactado: se realizó un primer acercamiento.
- Conectado: existe una relación confirmada.
- Declinado: la contraparte no desea continuar.
- Inactivo: relación detenida o sin actividad vigente.

Las tareas guardan canal, prioridad, fecha y resultado. El sistema no envía mensajes automáticos ni realiza llamadas por sí solo; crea y mantiene la cola para que el responsable ejecute el contacto autorizado y registre el resultado.

## Integridad, consentimiento y protección de datos

- Los perfiles son privados por defecto.
- Los teléfonos y correos están separados de las fichas y sujetos a RLS independiente.
- Compartir el perfil no implica compartir contacto.
- Los contactos solo aparecen entre workspaces cuando el propietario comparte explícitamente tanto el perfil como el contacto.
- Las relaciones y tareas son privadas al workspace que las creó.
- El operador no puede marcar una organización como verificada por el mero hecho de importarla de un directorio.
- Las estadísticas de INEGI y SIAP son contexto territorial; no son inventario, oferta en tiempo real, contactos individuales ni compromisos comerciales.
- La importación se limita a 200 filas por lote y deduplica por nombre y municipio.
- No se extraen contactos indiscriminadamente ni se envían comunicaciones sin autorización.

## Preparación para distribución

La red debe generar las métricas que habiliten la siguiente etapa:
- concentración de oferta y demanda por municipio y localidad;
- tipos de producto, temporada, frecuencia y escala de suministro;
- disponibilidad de transporte, almacenamiento, empaque y frío;
- necesidades de acopio y servicios no cubiertas;
- trazabilidad de relaciones y resultados de entregas.

Los nodos de acopio y corredores de distribución solo se priorizan después de contrastar volúmenes reales, frecuencia, costos logísticos, infraestructura existente y demanda verificada.

## Fuentes iniciales de investigación

- INEGI, Censo Agropecuario 2022: https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2023/CA_Def/CA_Def2022_Qro.pdf
- SADER Querétaro: https://www.gob.mx/agricultura/queretaro/es
- Procuraduría Agraria, Representación Querétaro: https://www.gob.mx/pa/documentos/representacion-queretaro
- SIAP, datos abiertos agrícolas: https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php
- SIAP, cierre pecuario: https://nube.agricultura.gob.mx/cierre_pecuario/
- SNIIM: https://www.economia-sniim.gob.mx/analisis/Precios.asp

Estas fuentes son puertas de investigación, no alianzas ni fuentes de disponibilidad individual en tiempo real.
