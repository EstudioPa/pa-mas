# PA+

App de control de obra de **Estudio PA+** (arquitectura y construcción): obras, partidas, facturas, maestros, asistencia, libro de obra, informes al cliente y contador.

Es una app web instalable (PWA) sobre Firebase:

- `public/` la app. `index.html` es la app; `pa-runtime.js` la conecta a Firebase (base de datos, archivos, quién es cada celular); `sw.js` la deja instalable, funcionando con mala señal y sirviendo las fotos.
- `firestore.rules`, `storage.rules` quién puede ver y cambiar qué. Jefes = correos de la lista (entran con Google). Maestros, clientes y contador = celulares que el Jefe autoriza (QR o aprobando su solicitud).
- `functions/` tareas automáticas: aviso de las 9:00 (lun–vie) a quien no ha marcado y al Jefe; borrado de fotos de más de 2 años (nunca PDF ni planos).
- `public/agentes.js` los 4 agentes (pago de maestros, gastos, avance e informe al cliente). Son reglas fijas, sin IA de pago: la app las usa para mostrar qué revisar y `functions/revisar.js` para avisar al celular (al publicar se copia a `functions/`). Solo avisan y proponen.
- `.github/workflows/publicar.yml` publica en Firebase con cada cambio en `main` (necesita el secreto `FIREBASE_SERVICE_ACCOUNT`).

Para configurar: completar `public/config.js` y `.firebaserc` con el proyecto Firebase, y poner los correos de los Jefes en `config.js`, `firestore.rules` y `storage.rules`.
