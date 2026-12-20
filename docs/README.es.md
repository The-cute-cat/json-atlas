# JSON Atlas

[English](../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md)

**Abre solo las ramas de JSON que quieres leer.**

JSON Atlas es un lector y editor gratuito y de código abierto para archivos locales JSON, JSONL y NDJSON. Despliega datos anidados, busca campos por clave o valor y edita el texto fuente en la vista IDE. La aplicación analiza, indexa y busca el contenido localmente; nada se sube.

[![Release](https://img.shields.io/github/v/release/The-cute-cat/json-atlas?label=release)](https://github.com/The-cute-cat/json-atlas/releases)
[![CI](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](../LICENSE)

[Sitio del proyecto](https://the-cute-cat.github.io/json-atlas/) · [Probar en el navegador](https://the-cute-cat.github.io/json-atlas/app.html) · [Descargar la aplicación de escritorio](https://github.com/The-cute-cat/json-atlas/releases) · [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) · [Informar de un problema](https://github.com/The-cute-cat/json-atlas/issues/new/choose)

![Respuesta de API de ejemplo en el árbol de JSON Atlas](../assets/screenshots/hero.png)

**Un millón de registros en un archivo JSONL de 10 GB.** En una prueba de la versión de escritorio para Windows, JSON Atlas mostró la raíz en **5,36 s** en la primera apertura y en **0,92–1,09 s** al reabrir dos veces con un índice guardado. Puedes navegar mientras se ejecuta la verificación. [Consulta las pruebas de 1, 5 y 10 GB](performance.md).

### Por qué lo hice

A menudo abría un archivo JSON buscando un campo y encontraba ramas que no necesitaba ocupando casi toda la pantalla. Cuanto más anidado estaba, más difícil era seguir la rama que me importaba. Creé JSON Atlas para poder abrir esa rama un nivel cada vez y dejar el resto plegado.

## Funciones

- **Lectura:** expansión tipo mapa mental, desplazamiento y zoom, vista previa de campos largos con texto completo bajo demanda, y JSON incrustado en cadenas abierto como subárbol virtual.
- **Búsqueda:** distingue mayúsculas y minúsculas, palabras completas Unicode y expresiones regulares comunes, con un ámbito opcional limitado al nodo seleccionado y navegación bidireccional por resultados.
- **Archivos grandes:** las ramas se abren en lotes con lecturas paginadas; por encima del umbral, un índice en disco en segundo plano sirve las páginas bajo demanda y los escaneos y búsquedas se pueden cancelar.
- **JSONL:** abre registros por línea directamente sin convertirlos primero a un arreglo JSON.
- **Edición:** edición de nodos en el árbol y vista de texto IDE con el mismo contenido e historial de deshacer, con formato, guardado y Guardar como para archivos pequeños; los archivos grandes indexados son de solo lectura.
- **Exportación de modelos:** previsualiza, copia o guarda modelos inferidos de archivos JSON aptos para Java, Kotlin, TypeScript, C#, Python, Go y Rust.
- **Organización:** oculta campos, reutiliza plantillas de expansión y conserva los elementos de arreglo expandidos al cambiar de archivo o restaurar una sesión.
- **Privacidad:** el contenido del archivo nunca se sube; el análisis, la indexación y la búsqueda se ejecutan localmente.

### Elegir una edición

| | Escritorio de Windows | Navegador |
| --- | --- | --- |
| Para qué sirve | Lectura y edición local diaria | Probar sin instalar; empezar con archivos pequeños |
| Tratamiento de archivos | Crea un índice en disco por encima del umbral y lee por páginas | Analiza en memoria por debajo del umbral y rechaza archivos mayores |
| Guardado | Escribe en el archivo original o guarda una copia | Descarga una copia editada |
| Edición de archivos grandes | El modo indexado es de solo lectura | El IDE tiene límites de estructura y tamaño de texto |

La edición de navegador carga los recursos del sitio en la primera visita, pero procesa el contenido del archivo en tu navegador. La versión HTML independiente se puede guardar y ejecutar sin conexión; los límites del navegador pueden afectar las tareas en segundo plano. Usa la aplicación de escritorio para archivos grandes: el tiempo de indexación inicial depende de los datos y del dispositivo.

## Instalación

[Releases](https://github.com/The-cute-cat/json-atlas/releases) incluye versiones estables y preliminares: un instalador EXE bilingüe de Windows y un ZIP portátil, además de instaladores MSI separados en inglés (`en-US`) y chino simplificado (`zh-CN`) para las versiones estables. Las compilaciones estables de Windows también se publican en [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) como MSIX; la edición de la tienda se actualiza mediante Microsoft Store y muestra la versión del paquete (por ejemplo `1.5.0.0`) en lugar de la versión de la aplicación (`0.5.0`).

La interfaz usa el primer idioma compatible de tu lista de preferencias (inglés y chino simplificado; inglés como alternativa). Cámbialo en **Settings → Appearance and view → Interface language** y luego reinicia la aplicación de escritorio o recarga la versión web para aplicar el cambio.

| Edición | Requisitos e instalación |
| --- | --- |
| Escritorio de Windows | Windows 10/11 de 64 bits y Microsoft Edge WebView2. Usa el instalador EXE/MSI o el paquete portátil de [Releases](https://github.com/The-cute-cat/json-atlas/releases). |
| Microsoft Store | Windows 10/11 de 64 bits. Versión estable desde [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD); las actualizaciones vienen de la tienda, así que la comprobación de la aplicación solo apunta a GitHub Releases. |
| Navegador | Abre la [aplicación web](https://the-cute-cat.github.io/json-atlas/app.html). La versión HTML independiente funciona sin conexión; al guardar se descarga una copia editada. |
| Vista previa para macOS | Apple silicon y macOS 15 o posterior. Descarga el artefacto de una [ejecución correcta del flujo de vista previa](https://github.com/The-cute-cat/json-atlas/actions/workflows/macos-preview.yml). Sin notarizar; Gatekeeper puede bloquearla. |
| Escritorio de Linux | El soporte oficial de x86_64 comienza con la versión estable 0.6.0: `.deb` para Ubuntu 24.04 / 26.04 LTS, Debian 12 / 13 o Linux Mint 22.x; `.rpm` para Fedora Workstation 44 / 45. Arch Linux y openSUSE Tumbleweed pueden probar el AppImage. |

La aplicación de escritorio comprueba a diario GitHub Releases en busca de versiones estables; **Check for updates** abre un diálogo con el resultado y la opción de desactivar las comprobaciones automáticas. Cuando una actualización estable incluye un paquete de Linux compatible, **Download update** abre la descarga del instalador en el navegador; instálalo sobre la versión actual o sustituye el AppImage. Si la aplicación avisa de que falta el entorno WebView2, instala Evergreen Runtime desde [Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download).

Los instaladores de Windows pueden asociar `.json`, `.jsonl`, `.ndjson` y `.jsonlines`. El instalador EXE ofrece la opción mientras que el MSI registra esos tipos; desinstala el EXE antes de pasar al MSI. Si otra aplicación está establecida como predeterminada, elige JSON Atlas en *Configuración → Aplicaciones → Aplicaciones predeterminadas* de Windows. Al desinstalar el MSI se borran sin preguntar la configuración local, el historial de lectura y la caché del usuario actual; las actualizaciones los conservan. Solo se eliminan directorios propios de la aplicación y los datos de otros usuarios de Windows no se tocan. En macOS se desinstala moviendo la aplicación a la Papelera; pueden quedar datos en `~/Library/Application Support/io.hopecat.jsonatlas` y `~/Library/Caches/io.hopecat.jsonatlas`.

En Linux, instala el DEB con `sudo apt install ./package.deb` o el RPM con `sudo dnf install ./package.rpm`. Las compilaciones con etiquetas preliminares son vistas previas. Para eliminar las cachés de índice antes de desinstalar, cierra JSON Atlas y ejecuta `json-atlas --clean-index-cache` (o `./YourFile.AppImage --clean-index-cache`) como tu usuario de escritorio sin sudo; se conservan documentos y ajustes. Después quita el paquete con `apt remove` o `dnf remove`. Consulta las [instrucciones de compilación y pruebas para Linux](../CONTRIBUTING.md#linux-x86_64-构建与验收).

El soporte oficial para IDE comienza con la versión estable **0.6.0** mediante los complementos **JSON Atlas Local**, que ofrecen una vista previa de árbol de solo lectura para archivos locales JSON y JSON Lines guardados de hasta 32 MiB.

| Complemento | Requisitos | Instalación |
| --- | --- | --- |
| VS Code | VS Code de escritorio 1.90 o posterior | [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=The-cute-cat.json-atlas-local) · [Guía de VS Code](../extensions/vscode/README.md) |
| IntelliJ Platform | El complemento 0.1.8 requiere 2026.2 (compilación `262`) o posterior con JCEF | [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37319-json-atlas-local) · [Guía de IntelliJ Platform](../extensions/intellij/README.md) |

### Verificar las descargas de versiones

Los instaladores de Windows y el ejecutable portátil distribuidos mediante GitHub Releases no llevan firma de código de Windows, por lo que Windows puede mostrar una advertencia de SmartScreen o un editor desconocido. En las versiones que incluyen atestaciones de compilación de GitHub Actions, verifica con [GitHub CLI](https://cli.github.com/), sustituyendo `downloaded-file` por la ruta del adjunto original (verifica los ZIP antes de extraerlos):

```sh
gh attestation verify "downloaded-file" --repo The-cute-cat/json-atlas
```

Las atestaciones verifican el origen de la compilación y la integridad del archivo; Windows sigue aplicando sus propias comprobaciones de firma y puede mostrar una advertencia aunque la verificación sea correcta. [Guía de GitHub sobre atestaciones de compilación](https://docs.github.com/en/actions/concepts/security/artifact-attestations)

## Primeros pasos

1. Arrastra un archivo a la aplicación, ábrelo con Ctrl/⌘+O o haz doble clic en un archivo JSON / JSONL asociado. JSONL se abre directamente como un registro por línea.
2. Haz clic en la flecha de un nodo para desplegarlo. Arrastra el fondo o desplázate para moverte; mantén Ctrl/⌘ mientras haces scroll para ampliar. Los archivos pequeños se analizan en memoria; los grandes se cargan por páginas.
3. Pulsa Ctrl/⌘+F para la búsqueda avanzada. Cambia entre archivos abiertos en la barra lateral; la aplicación de escritorio distingue archivos con el mismo nombre por su ruta local completa.
4. Pulsa Ctrl/⌘+N para crear un documento JSON vacío. Selecciona un objeto o un arreglo y haz clic en **+** para añadir un hijo o un elemento de arreglo. Las ediciones aplicadas en documentos nuevos se guardan como borradores y se restauran tras reiniciar; guardar o descartar explícitamente un borrador lo elimina.

Pega JSON o JSONL en el lienzo con Ctrl/⌘+V para abrir un documento temporal; la aplicación usa directamente el texto de ese evento de pegado. Un documento pegado empieza sin guardar, queda excluido de la recuperación al reiniciar en escritorio y pide una ubicación en el primer guardado correcto; cancelar o un guardado fallido lo deja como temporal. La edición de navegador solo descarga una copia. La aplicación de escritorio solo acepta rutas locales: copia los archivos de recursos UNC o unidades de red asignadas al almacenamiento local antes de abrirlos.

## Vista IDE

En **Settings → Appearance and view → File view mode**, elige *las estructuras simples usan el IDE automáticamente* o *preferir el IDE*; el árbol es lo predeterminado. Usa **View → IDE view** para cambiar la vista del archivo actual en escritorio o en el navegador. Ambas vistas comparten contenido, ediciones y resultados de búsqueda, y la búsqueda en el IDE salta a la línea correspondiente.

El modo automático se aplica a estructuras de hasta 2000 valores y 12 niveles; preferir IDE lo amplía a 10 000 valores y 64 niveles. Ambos limitan a unos 2 millones de caracteres y 20 000 líneas, y vuelven al árbol si se superan. Los archivos por encima del umbral de memoria o ya indexados en disco siempre usan la vista de árbol; desactivar **Limit IDE for complex files** permite usar el IDE manualmente en archivos complejos dentro del umbral.

El IDE edita el texto fuente directamente, incluido renombrar claves y añadir o eliminar campos. Los cambios permanecen en una copia de trabajo hasta que **File → Save** (Ctrl/⌘+S) los escribe de vuelta o **File → Save As** (Ctrl/⌘+Shift+S) exporta una copia. Los errores de sintaxis pueden existir temporalmente en el borrador y sobreviven al cambio de archivo; corrígelos antes de cambiar a la vista de árbol o guardar. Ambas vistas comparten el historial de deshacer y rehacer sin límite de pasos en archivos normales; por encima del umbral de archivos grandes, el historial se limita a 50 pasos y puede reducirse a 10 según el tamaño de la instantánea.

Elige **Edit → Format document** o pulsa Ctrl+Alt+L / ⌘+⌥+L para formatear con sangría de dos espacios; JSONL pasa a un registro por línea sin importar la opción de primer registro del árbol. El formato valida todo el documento, informa de errores o líneas de comentario y se puede deshacer. El plegado, el coloreado de corchetes por nivel de anidación y las guías de estructura ayudan a leer; el plegado solo afecta a la visualización, y **Settings → Appearance and view → Keep IDE fold arrows visible** controla si los iconos de plegado se muestran siempre. Ctrl/⌘ con `+` / `-` cambia el tamaño de fuente del IDE, Ctrl/⌘+0 lo restablece y Ctrl/⌘+rueda también hace zoom. El zoom solo afecta a la visualización.

## Atajos de teclado

Las acciones habituales siguen el [mapa de teclado de IDEA para Windows](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html) y el [mapa de macOS](https://www.jetbrains.com/help/idea/reference-keymap-mac-default.html); más atajos y elementos del menú contextual se pueden personalizar en **Settings → Keyboard and menus**. Se muestra Ctrl o ⌘ según tu sistema.

| Acción | Windows / Linux | macOS |
| --- | --- | --- |
| Abrir archivo / Nuevo documento vacío | Ctrl+O / Ctrl+N | ⌘+O / ⌘+N |
| Guardar / Guardar como | Ctrl+S / Ctrl+Shift+S | ⌘+S / ⌘+Shift+S |
| Deshacer / Rehacer | Ctrl+Z / Ctrl+Shift+Z (o Ctrl+Y) | ⌘+Z / ⌘+Shift+Z |
| Buscar / Siguiente / Anterior coincidencia | Ctrl+F, F3 / Shift+F3 | ⌘+F, ⌘+G / ⌘+Shift+G |
| Formatear documento IDE | Ctrl+Alt+L | ⌘+⌥+L |
| Cambiar vista árbol / IDE | Ctrl+Alt+V o Ctrl+Shift+F6 | ⌘+⌥+V |
| Cambiar modo de edición del árbol | Ctrl+Alt+E o Ctrl+Shift+E | ⌘+⌥+E |
| Desplegar todo / Plegar todo | Ctrl+Shift+teclado numérico + / − | ⌘+Shift+teclado numérico + / − |
| Configuración / Acerca de | Ctrl+Alt+S / F1 | ⌘+, / F1 |
| Cerrar archivo actual | Ctrl+F4 | ⌘+W |

Desplegar y plegar solo actúan sobre la vista de árbol y respetan la paginación y los límites de nodos mostrados. Los campos de entrada normales conservan su propio deshacer de texto y movimiento del cursor; los atajos de documento no se ejecutan mientras hay un diálogo abierto o un método de entrada está componiendo texto.

## Edición de nodos

Selecciona la tarjeta de un nodo del árbol y pulsa Ctrl/⌘+C para copiar su contenido, igual que *Copiar contenido del nodo* en el menú contextual: los objetos y arreglos se convierten en JSON formateado y las cadenas en texto sin comillas. *Copiar ruta* copia la ruta JSON completa del nodo, por ejemplo `$.records[0].metadata`. Los campos de entrada, el IDE y las selecciones de texto existentes conservan la copia normal.

Haz clic en la flecha de un nodo para desplegarlo un nivel. Haz doble clic en la línea vertical de una rama para saltar a su padre; **Settings → Tree reading** permite cambiar esa acción o desactivarla. Haz clic en el porcentaje de zoom de la esquina inferior derecha para volver al 100 % alrededor del centro actual del lienzo.

Con clic derecho en **Ocultar nodo temporalmente** ocultas ese nodo y sus descendientes en la vista de árbol y la búsqueda del archivo actual; mantén Ctrl al abrir el menú contextual para ignorar los índices de arreglo y ocultar todos los nodos coincidentes. Restaura rutas en **Administrar reglas de ocultación** desde el menú contextual del lienzo vacío; las reglas temporales se borran al cerrar el archivo. En **More → Editor de plantillas**, marca los campos que se mostrarán en archivos y elementos de arreglo; **Aplicar plantilla** guarda la regla y **Salir del editor de plantillas** descarta los cambios. El modo plantilla admite búsqueda avanzada Ctrl/⌘+F, y el icono del ojo oculta o muestra todas las coincidencias.

Con clic derecho en *Editar nodo…* cambias cadenas, números, booleanos, `null`, objetos o arreglos; las cadenas son texto plano y los demás tipos requieren JSON válido. Activa **Edit → Edit mode** para editar haciendo clic en una tarjeta; **Edit → Undo changes** usa el historial de deshacer compartido. Con *Vim-style editing shortcuts* activado, pulsa `i` en el lienzo vacío para editar y Esc para salir. Los documentos nuevos admiten ediciones estructurales directamente en el lienzo; los archivos grandes indexados en disco y los nodos JSON virtuales expandidos desde cadenas siguen siendo de solo lectura.

Los cambios permanecen en una copia de trabajo. En escritorio, Ctrl/⌘+S o **File → Save** escribe en el archivo original; si cambió en disco, el guardado se detiene y ofrece reabrir o Guardar como. Aún puedes deshacer después de guardar. Al cerrar un archivo sin guardar o salir se pide confirmación; la edición de navegador descarga una copia editada. Un JSONL editado en el árbol exporta solo registros válidos, descartando comentarios, líneas vacías y líneas defectuosas omitidas; si se omitieron líneas al cargar, al guardar directamente se pide usar Guardar como. Si un archivo de escritorio abierto se elimina, la copia en memoria pasa a estar sin guardar y se puede guardar en otra ubicación; los archivos indexados o descargados de memoria muestran **File missing**.

## Exportar modelos de datos

Abre **More → Export data classes…** con un archivo JSON que cumpla el límite de tamaño del modo de diseño. Elige un lenguaje (POJO, Record o Lombok de Java; tipos de TypeScript o esquemas Zod; Pydantic o dataclasses de Python; Kotlin, C#, Go, Rust) y el nombre del tipo raíz, y luego previsualiza, copia o guarda el código generado. Las opciones incluyen detección de candidatos de enumeración y fechas. La inferencia usa el documento completo; la vista previa puede mostrar solo el comienzo de salidas largas, mientras que copiar y exportar usan el código completo.

## Búsqueda

La barra de herramientas tiene un cuadro de búsqueda rápida. Pulsa Ctrl+F o elige **View → Find…** para abrir el panel emergente avanzado: arrastra su asa izquierda para moverlo, haz clic en el pin para fijarlo y se recuerdan la posición y el estado de fijación. `Aa` activa mayúsculas y minúsculas, `ab` palabras completas y `.*` expresiones regulares. Enter / Shift+Enter, las flechas o F3 / Shift+F3 recorren los resultados; Esc o × cierra el panel y conserva los resultados. Las expresiones regulares admiten grupos, clases de caracteres, repetición, anclas y propiedades Unicode; no se admiten lookaround ni referencias inversas, y los errores aparecen bajo la barra de búsqueda.

Primero haz clic en un nodo del árbol y luego activa `≡` para buscar solo en ese nodo y sus descendientes; cambiar de archivo o borrar la búsqueda sale del ámbito. Los campos ocultos siguen excluidos y se listan como máximo 1000 coincidencias.

Buscar un literal numérico como `1e21` también coincide con los números JSON del mismo valor, aunque el texto guardado se escriba de otra forma. Las expresiones regulares y el contenido de las cadenas siguen coincidiendo por texto.

## Archivos grandes y límites conocidos

Abre **View → Settings… → Rendimiento y memoria → Umbral para archivos grandes** (64 MB por defecto). La aplicación de escritorio indexa en disco los archivos mayores y puede reutilizar un índice guardado tras reiniciar. Consulta la [guía de archivos grandes](guides/large-files.md) (en inglés) para opciones de umbral, reutilización de índices y ajustes de memoria.

- **Expansión paginada.** Las ramas indexadas y las ramas en memoria con más de 3000 hijos muestran 1–1000 elementos por página (100 por defecto), ajustable en **Performance and memory → Items per page**; las demás ramas en memoria se abren en una sola página. La expansión masiva se detiene al llegar a unos 5000 nodos mostrados; recorta nodos lejanos o pliega ramas para continuar.
- **Carga diferida.** En **Performance and memory → Large-file reading mode**, elige **Lazy loading** para abrir un archivo grande con una sola página y seguir escaneando al pasar de página. Usa **Index navigation** para ver el progreso, saltar o crear un índice completo. La búsqueda solo cubre la página actual.
- **Limpieza del índice en disco.** En **Performance and memory**, ajusta **Index idle days**, **Index disk budget (MiB)** o ambos para eliminar índices en disco sin usar (desactivado por defecto); los índices de archivos de la barra de archivos y los que están en uso se conservan.
- **Renderizado según la vista:** los árboles grandes en memoria aplazan la maquetación y el dibujo de nodos fuera de pantalla; los árboles indexados sustituyen las hojas lejanas por marcadores del mismo tamaño y las restauran al volver o seleccionar un resultado de búsqueda.
- La caché de páginas indexadas tiene un presupuesto fijo y prioriza las páginas visibles; cambiar la consulta o cerrar el documento cancela la búsqueda en segundo plano.
- Los campos largos muestran una vista previa; una lectura o copia de texto completo se limita a 8 MiB (la búsqueda no está sujeta a este límite).
- El modo indexado admite como máximo 128 niveles de anidación JSON y nombres de campo de hasta 64 KiB.
- La edición de navegador solo abre archivos dentro del umbral y carga el archivo entero en memoria.

Para preguntas de instalación o uso que necesiten respuesta privada, contacta con [support@hopecat.dpdns.org](mailto:support@hopecat.dpdns.org). Esta dirección es para el soporte de usuarios de JSON Atlas. Las promociones no solicitadas, el correo masivo automatizado, el spam y los mensajes no relacionados con el soporte no recibirán respuesta. Para informes de seguridad, consulta la [política de seguridad](../SECURITY.md).

## Historial de estrellas

<a href="https://www.star-history.com/?repos=the-cute-cat%2Fjson-atlas&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
 </picture>
</a>

## Desarrollo y licencia

Para desarrollo en navegador ejecuta `npm ci` y luego `npm run dev`. Para escritorio, instala los requisitos del [guía de contribución](../CONTRIBUTING.md) y ejecuta `npm run desktop:dev`. Consulta [Releases](https://github.com/The-cute-cat/json-atlas/releases) para compilaciones publicadas y el [registro de cambios](../CHANGELOG.md) para el historial completo. JSON Atlas se distribuye bajo [Apache-2.0](../LICENSE). Copyright © 2026 The_cute_cat y colaboradores.
