# Seguridad, aislamiento y límites de datos de NODALTRA Agro

## Modelo de tenant

Cada empresa opera en un tenant. Productores, sitios, lotes, compradores, ofertas internas, órdenes internas, embarques, costes, documentos, observaciones, liquidaciones y auditoría quedan aislados por tenant.

PostgreSQL utiliza:
- \`nodaltra_current_tenant_id()\` y \`nodaltra_current_user_id()\` con configuración transaction-local.
- Row Level Security activado y forzado en tablas tenant-scoped.
- Claves compuestas \`(tenant_id,id)\` en relaciones para impedir referencias cruzadas a registros privados de otra empresa.
- Proyecciones explícitas de publicación que comparten sólo campos seleccionados.
- Órdenes multiempresa con las dos partes explícitas: seller tenant y buyer tenant.

## Qué puede verse entre empresas

Cuando un tenant publica una oferta/demanda se crea un read model distinto; no se publica la fila privada original. La red pública sólo expone campos comerciales definidos en \`public_marketplace_offers\` y \`public_marketplace_demands\`.

La orden bilateral sólo permite a las partes leer la información de esa operación. El comprador no obtiene acceso a productores, inventario ni notas privadas del vendedor. El vendedor no obtiene acceso a otros compradores ni a documentos privados del comprador.

## Roles

- owner: titular del workspace.
- admin: configuración y revisión.
- operator: operación del día a día.
- viewer: lectura.

Las rutas mutables requieren owner/admin/operator; acciones de verificación y administración requieren owner/admin. La base RLS sigue siendo el límite de aislamiento; los filtros de la API no son el control primario.

## Sesión

- Password hash: scrypt + salt.
- Access token: HMAC SHA-256, issuer/audience, expiración.
- Navegador: cookie HttpOnly, SameSite=Strict, Secure en producción.
- Integraciones: Bearer token válido.
- Mutaciones autenticadas con cookie: validación ejecutada de Origin same-host; peticiones cookie sin Origin se rechazan. No se habilita CORS abierto.
- Logout: POST /api/v1/auth/logout expira la cookie sin devolver el token al navegador.
- Logout: expiración de cookie en navegador.

La sesión actual tiene vida de 12 horas. No se ofrece todavía revocación individual de todos los tokens emitidos; rotar \`SAAS_JWT_SECRET\` invalida todas las sesiones. Añadir rotación, sesiones revocables y MFA antes de operar con datos altamente sensibles.

## Eventos y auditoría

Los eventos críticos de orden y embarque multiempresa, pagos, auditoría central y trazabilidad operativa son append-only. Una corrección se registra como evento compensatorio. No se reescribe el hecho original.

## Configuración de PostgreSQL imprescindible

El rol de aplicación NO debe tener \`SUPERUSER\`, \`BYPASSRLS\` ni ser propietario de tablas. Debe conectarse por TLS y sólo recibir privilegios mínimos. En un proveedor administrado, verifica expresamente:
- \`rolsuper = false\`
- \`rolbypassrls = false\`
- el rol no es propietario de las tablas RLS.
- el rol sólo tiene los permisos necesarios.

El workflow de CI ejecuta PostgreSQL real con un rol `NOLOGIN`, `NOSUPERUSER` y `NOBYPASSRLS`: comprueba con tres tenants el aislamiento de productores, la visibilidad de ofertas/demandas publicadas, el acceso bilateral a órdenes/eventos y el ciclo de venta completo (reserva física, confirmación, embarque, recepción del comprador, fulfillment de demanda, conciliación de inventario, liquidación y pago). También aplica ambas migraciones dos veces. Repite estas pruebas en staging con el rol real de aplicación.

Ejecuta pruebas con tenant A y B:
1. A no puede leer ni escribir lotes, productores, compradores o eventos privados de B.
2. A y B sólo leen proyecciones de marketplace publicadas.
3. Una orden se ve sólo desde los dos tenants que son parte de esa orden.
4. A no puede modificar la orden en nombre de B ni cambiar seller/buyer IDs o precio/cantidad.
5. El buyer no puede aceptar el envío por el seller; el seller no puede confirmar recepción por el buyer.
6. Sólo el comprador puede aceptar la recepción y actualizar su propio requerimiento; sólo el vendedor puede conciliar su inventario físico. El inventario se descuenta una sola vez.
7. No se puede marcar una liquidación pagada sin pagos confirmados que cubran el neto.

## Controles aún necesarios antes de producción

- Rate limiting distribuido para login, bootstrap, imports, y creación de órdenes.
- MFA, invitaciones aceptadas por usuario y revocación individual de sesión.
- Backups cifrados y restore test; retención y recuperación ante desastre.
- Pruebas de penetración tenant isolation, autorización horizontal, CSRF, XSS y carga.
- Política formal de privacidad, retención, exportación, eliminación legal y contratos de tratamiento.
- Cifrado de objetos/documentos en storage privado, si se añade.
- Secret manager y rotación programada.
