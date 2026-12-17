# Continuidad del proyecto AYP

Trabajar en la carpeta local del proyecto. El fundador ha indicado que el trabajo es exclusivamente local. Mantener pruebas en el equipo y datos de ensayo ficticios. Una publicación, un envío a terceros, un repositorio remoto o una contratación requieren una instrucción posterior expresa del fundador.

Al iniciar una sesión, leer [el estado del proyecto](ESTADO_DEL_PROYECTO.md), su última entrada de bitácora y las tareas del frente activo. Consultar la [ruta hasta operación](sdd/ruta-hasta-operacion.md) cuando cambie el hito.

Al cerrar trabajo que cambie el proyecto, actualizar en la misma sesión el documento de origen y el estado. Registrar el resultado verificado, la evidencia local, el impedimento si existe, quién continúa y el primer paso para retomar. Conservar el historial. Sin cambios de estado, evitar entradas repetidas.

Recalcular el cuadro de tareas y guardar un corte de lectura con `pwsh -NoProfile -File ./sdd/actualizar-estado.ps1 -GuardarCorte`. Comprobarlo con `-Comprobar`. Al cambiar una función, ejecutar también `pwsh -NoProfile -File ./sdd/verificar.ps1`. Un resultado de trazabilidad comprueba documentos. Cada afirmación sobre el producto, el piloto o cobros requiere su evidencia propia.

Toda migración debe ser compatible con la versión anterior (`desplegar.mjs` migra la base antes de rotar instancias y el rollback no revierte migraciones): solo agregar columnas con valor por defecto, tablas nuevas o índices `CONCURRENTLY`; nunca renombrar ni borrar columnas o tablas en el mismo despliegue.
