# Módulo de revisión humana en `/admin`

Pantallas del panel de administración para resolver las salidas que `governance-service` retiene: preguntas y respuestas (Q&A), recomendador ético y gestión documental (RAG). AB#251 y AB#252.

## Acceso

- Rutas `/admin/dashboard/reviews` (bandeja) y `/admin/dashboard/reviews/:caseId` (expediente), dentro del módulo lazy `AdminModule` y protegidas por `loginGuard`. Enlace «Revisión humana» en la barra lateral.
- La sesión es la del administrador de Centinela (ADR 0005 del servicio). `AuthInterceptor` añade `X-Admin-Token` a toda llamada a `/api/governance/*` salvo las rutas del solicitante (`governed/`) y `health`. Un 401 o un 403 de esas rutas cierra la sesión del panel y vuelve a `/admin`, sin intentar renovar el JWT de usuario.
- `environment.apiGovernance = '/api/governance'`. El gateway reescribe ese prefijo a `/api/v1/` del servicio.

## Pantallas

**Bandeja.** Los filtros viven en la URL (`?tipo=rag&estado=expired`). En pantallas estrechas la tabla pasa a una lista con el plazo primero. Lista los expedientes por tipo (todos, Q&A, recomendador, RAG) y estado (pendientes por defecto, vencidos, aprobados, modificados, rechazados). Cada fila muestra el tipo, los motivos de retención en palabras, la política y versión, la fecha de recepción y el tiempo que queda; menos de dos horas se marca en ámbar. También permite abrir un expediente por su identificador. Las páginas siguientes se piden con el cursor opaco del servicio.

**Expediente.** Encabezado con estado, plazo, recepción y política; los códigos de razón con su explicación. Cuando el único código es `HUMAN_REVIEW_REQUIRED` o `RAG_REVIEW_REQUIRED`, el panel dice que la política retiene toda respuesta completa y que no se detectaron defectos, y aclara que la comprobación automática no juzga el contenido. La pestaña del navegador lleva el identificador del expediente. Las fechas se escriben con el mes en letras («21 dic 2026, 17:08») y en la zona horaria del revisor. El contenido depende del tipo:

- **Q&A:** la consulta original (los expedientes anteriores al ADR 0014 no la conservan y el panel lo dice), los pares retenidos y, por cada `source_article_id`, el título y el resumen del artículo en el corpus del buscador (`GET /api/search/v2/articles/{id}`). Atiende el hallazgo de la rúbrica de revisión de Q&A §9: el revisor necesita el texto de las fuentes. Un identificador que el corpus no tiene (404) muestra el título y el texto que envió el solicitante, marcados como no verificados; si tampoco hay texto, se titula «Fuente no disponible». En ambos casos dice qué puede hacer el revisor. El corpus siempre tiene prioridad sobre el texto enviado. Si la consulta falla por otra causa, el panel no afirma que la fuente falte y ofrece reintentar. La pantalla advierte que es el registro del corpus, no necesariamente el contexto que recibió el generador.
- **Recomendador:** la lista retenida sin nombres, con rango, institución, baja visibilidad, motivo de selección y puntajes, las métricas de equidad y los parámetros aplicados, y la propuesta de la política (`review_plan`) fila por fila.
- **RAG:** la consulta, la respuesta por párrafos numerados y los bloques recuperados en su orden. Los bloques empiezan plegados, con su título y «citado» o «no citado» a la vista. Cada cita numerada abre su bloque y ofrece volver a la cita. Se resaltan las citas sin bloque y el literal `[n]` que a veces copia el generador («cita sin número»).

**Decisión.** El bloque de resolución queda fijo al lado del expediente y mide lo mismo con cualquier desenlace; si el formulario es largo, se desplaza por dentro. Por debajo de 1120 px pasa debajo del expediente y una barra fija lleva hasta él. Aprobar, modificar o rechazar. Cada opción dice qué recibe el usuario y la propuesta de la política se marca, pero no se preselecciona. La confirmación recibe el foco, nombra la consecuencia y usa el verbo de la decisión («Rechazar definitivamente»). Salir con una decisión sin enviar pide confirmación. Tras resolver, «Siguiente pendiente» abre el expediente más próximo a vencer. La justificación se marca obligatoria con las reglas del servicio (D6 en ADR 0003 y ADR 0007): siempre en el recomendador; al modificar o rechazar Q&A y RAG; al aprobar una salida con `PARTIAL_GENERATION`, `SOURCE_EVIDENCE_INCOMPLETE` o `RAG_CITATION_WITHOUT_BLOCK`. Máximo 2000 caracteres. En Q&A y RAG, las etiquetas de la rúbrica (por par o por párrafo) son opcionales y se guardan como datos con la resolución (`rubric_labels`). Se refieren a la respuesta retenida, aunque el revisor la modifique. «Pasar a la justificación» las escribe además como texto. No sugieren un desenlace ni reemplazan la justificación. Al modificar, «Restaurar el texto original» deshace los cambios. Modificar permite:

- en Q&A, editar o retirar pares (al menos uno, y algún cambio);
- en el recomendador, retirar perfiles sin reordenar; la pantalla avisa cuando el revisor se aparta de la propuesta (desenlace libre, ADR 0007);
- en RAG, corregir `answer_text`; avisa si sigue citando posiciones sin bloque.

El servicio sigue siendo la autoridad: los errores 409 `CASE_EXPIRED` y `CASE_ALREADY_RESOLVED`, 422 `JUSTIFICATION_REQUIRED` e `INVALID_RECOMMENDATION_RESOLUTION`, 404, 503 y la falta de red se muestran con su mensaje y su `trace_id`. Ante un vencimiento o un conflicto, la pantalla ofrece recargar el estado real. Si el plazo vence con la pantalla abierta, el formulario se cierra.

Una resolución registrada se muestra con fecha, responsable (el rol administrador, o el servicio si venció), justificación, etiquetas de la rúbrica si las hay y, en el recomendador, la propuesta y si el revisor se apartó de ella.

## Contratos

Detalle, resolución y listado siguen `app/api/review_cases.py` de `governance-service`: detalle y resolución desde `20c57e6` (PR #17) y el listado desde `af88dec` (PR #31, ADR 0011). La consulta, el texto enviado y las etiquetas siguen el ADR 0014 (rama `feature/review-query-and-rubric-labels`).

**Orden de despliegue del ADR 0014:** migración `0004` del servicio, servicio y, por último, este panel. Con un servicio anterior, el panel muestra los expedientes sin consulta, pero una resolución con etiquetas recibe 422 `INVALID_REQUEST`.

### Listado de expedientes

Vigente en el servicio desde el ADR 0011 (antes era una propuesta de este módulo):

```
GET /api/v1/review-cases/?status=pending&case_type=qa&limit=25&cursor=<opaco>
X-Admin-Token: <token>

200 (Cache-Control: no-store) {
  "items": [
    {
      "case_id": "…",
      "case_type": "qa" | "recommendation" | "rag",
      "created_at": "ISO 8601",
      "expires_at": "ISO 8601",
      "status": "pending" | "expired" | "approve" | "modify" | "reject",
      "policy": { "policy_id": "…", "version": "…" },
      "reason_codes": ["…"]
    }
  ],
  "next_cursor": "…" | null
}
```

Solo metadatos, sin contenido protegido (pares, listas, bloques ni justificaciones). `status` es `pending` por defecto y un pendiente con el plazo cumplido se lista como `expired`. El orden es por plazo y luego por ID. `limit` va de 1 a 100 (25 por defecto). Un `cursor` que no se puede decodificar, o un filtro o límite fuera de rango, responde 422 `INVALID_REQUEST`. El front ya no trata un 404 o 405 del listado como «listado no disponible»: cualquier error se muestra con su código y su `trace_id`.

### Sección `rag` del expediente

Sigue `docs/contracts/rag-ask.v1.md` de `governance-service` (`e53f754`, rama `feature/governed-rag-ask`): `rag.query`, `rag.answer_text`, `rag.blocks[]` (`cite_id`, `title`, `authors_mention`, `authors_raw`, `year`, `doi_raw` y `text`), `rag.cited_positions` y `rag.unresolved_positions`. La modificación envía `answer_text`; el front exige, como el servicio (422 `INVALID_RAG_CORRECTION`), que la corrección cite al menos una fuente y que todas sus citas tengan bloque. Aprobar con `RAG_CITATION_WITHOUT_BLOCK` o `RAG_CITATIONS_MISSING` exige justificación.

### Expediente de explicación (P4)

Sigue `docs/contracts/decision-explanation.v1.md` de `governance-service` (`761815a`, rama `feature/decision-explanations`). Se consulta en `GET /api/governance/assessments/{assessment_id}/explanation`, con el `assessment_id` del expediente.

La sección «Por qué decidió así la política» cierra la hoja del expediente y muestra:

- el veredicto original;
- las reglas activadas;
- la política y sus parámetros, tal como quedaron registrados;
- los parámetros aplicados, cuando existen;
- la evidencia que vio la política:
  - en Q&A, el número de pares y las fuentes del conjunto de la respuesta, sin atribuirlas a cada par;
  - en el recomendador, el orden de la lista con el rango sin equidad;
  - en RAG, las citas con bloque y sin bloque, y las fuentes.

Si la evidencia ya se eliminó por retención, la sección lo indica. Los errores `ASSESSMENT_NOT_FOUND` y `EXPLANATION_UNAVAILABLE` se muestran con su traza y la opción de reintentar.

## Doble de pruebas local

`tools/admin-review-stub/server.mjs` implementa estos contratos con datos sintéticos (Node, sin dependencias) para recorrer las pantallas sin backend:

```bash
node tools/admin-review-stub/server.mjs          # http://127.0.0.1:8099
npx ng serve --port 4300 --proxy-config tools/admin-review-stub/proxy.json
```

En `http://localhost:4300/admin` cualquier usuario y clave inician la sesión de prueba. El doble no es el servicio: no persiste entre reinicios, no repite una resolución idéntica con 200 y no valida el token contra `search-service`. Su listado sigue el ADR 0011: filtros, límite, cursor opaco y 422 `INVALID_REQUEST`. La integración con el servicio real queda pendiente del despliegue en staging.

## Pruebas

```bash
npx ng test --watch=false --browsers=ChromeHeadless --code-coverage
```

Cubren el servicio (rutas, parámetros y traducción de errores), las reglas (justificación, apartamiento del plan, citas y plazos), la bandeja, el expediente de los tres tipos, el formulario de decisión y el interceptor.

## Diseño

Dirección «Expediente institucional», elegida por Eddy el 2026-11-30. Cubre la estructura de `/admin` (barra lateral, encabezado y migas de pan) y el módulo de revisión. Las demás páginas del panel heredan la estructura, pero su contenido no cambia.

- **Sistema:** `src/admin-theme.css`, acotado a `.cv-admin`.
  - Tokens de escritorio (`--cv-desk`), hoja (`--cv-sheet`), tinta y reglas.
  - El azul de Centinela (`--cv-navy`) solo marca la acción y la selección.
  - Ámbar, rojo y verde marcan los estados.
- **Tipografía:**
  - Source Serif 4 para títulos y para el texto que se revisa (respuestas, fuentes y justificación).
  - IBM Plex Sans para controles y datos, con cifras tabulares.
  - Ambas son variables, con licencia OFL y alojadas en `src/assets/fonts/admin/`.
- **Piezas:**
  - La bandeja es un libro de registro y el expediente, una hoja sobre el escritorio.
  - El estado aparece como sello de doble línea.
  - En Q&A, las fuentes van al margen de la respuesta si la hoja tiene al menos 44rem; si no, debajo.
  - La resolución funciona como bloque de firma.
- **Especificidad:** `styles.css` impone `* { font-family: Arial }`, Material aplica `.mat-typography h1` y Bootstrap fija el espaciado 3 a 5 con `!important`. Por eso el tema usa clases propias prefijadas con `.cv-admin` en lugar de utilidades de Tailwind.
- **Componentes compartidos:**
  - `app-review-panel` (sección de la hoja);
  - `app-review-deadline` (plazo como texto o como sello);
  - `app-review-reasons`;
  - `app-review-error`;
  - los pipes `reviewDate` y `reviewNumber`.
