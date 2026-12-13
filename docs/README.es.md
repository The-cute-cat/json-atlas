# JSON Atlas

[English](../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md)

**Explora JSON y JSONL nivel por nivel en un árbol interactivo.**

JSON Atlas es una aplicación gratuita y de código abierto para leer y editar archivos locales JSON, JSONL y NDJSON. Despliega respuestas de API y configuraciones, busca claves o valores y edita el código fuente en la vista IDE. El análisis, la indexación y la búsqueda se realizan en tu dispositivo.

[Sitio del proyecto](https://the-cute-cat.github.io/json-atlas/) · [Probar en el navegador](https://the-cute-cat.github.io/json-atlas/app.html) · [Descargar la aplicación de escritorio](https://github.com/The-cute-cat/json-atlas/releases) · [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) · [Informar de un problema](https://github.com/The-cute-cat/json-atlas/issues/new/choose)

![Respuesta de API de ejemplo en el árbol de JSON Atlas](../assets/screenshots/hero.png)

## Instalación

Para Windows 10 y 11 de 64 bits, elige el instalador EXE o MSI. Se requiere Microsoft Edge WebView2. También hay un paquete portátil y una versión para el navegador. La versión de un solo archivo HTML funciona sin conexión. Consulta la [guía de instalación](../README.md#install) para ver los detalles de Windows y de la versión preliminar para equipos Apple Silicon con macOS 15 o posterior.

La versión estable también está disponible en [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD); las actualizaciones las entrega la tienda.

La aplicación de escritorio para Linux x86_64 tiene soporte oficial a partir de la versión estable 0.6.0. Consulta la [guía de instalación](../README.md#install) para ver las distribuciones y los formatos de paquete compatibles.

Está previsto ofrecer soporte oficial para los complementos JSON Atlas Local de **VS Code** e **IntelliJ Platform** en una futura versión estable. Las versiones preliminares están disponibles en [GitHub Releases](https://github.com/The-cute-cat/json-atlas/releases). Consulta las instrucciones de instalación para [VS Code](../extensions/vscode/README.md) e [IntelliJ Platform](../extensions/intellij/README.md).

En el primer inicio, la aplicación usa el primer idioma compatible de tu lista de preferencias. Admite inglés y chino simplificado. Si no encuentra una coincidencia, usa inglés. Puedes cambiar el idioma en **Settings → Appearance and view → Interface language** y volver a abrir la aplicación o recargar la página. En la aplicación de escritorio, abre la configuración desde **Ver → Configuración**. Usa **Archivo → Guardar** o **Guardar como** y **Ver → Buscar**.

## Primeros pasos

1. Arrastra un archivo o ábrelo con Ctrl/⌘+O. Los archivos JSONL se abren como registros por línea.
2. Pulsa la flecha junto a un nodo para desplegarlo. Arrastra el fondo o usa la rueda para desplazarte. Mantén pulsada Ctrl/⌘ mientras giras la rueda para ajustar el zoom. Cambia de archivo desde la barra lateral.
3. Pulsa Ctrl/⌘+F para abrir la búsqueda avanzada. Puedes distinguir mayúsculas y minúsculas, buscar palabras completas, usar expresiones regulares o limitar la búsqueda a la rama seleccionada.
4. Pulsa Ctrl/⌘+N para crear un JSON vacío. Selecciona un objeto o un arreglo y pulsa **+** para añadir un nodo hijo o un elemento. Los cambios aplicados a los nuevos documentos se guardan como borradores y se pueden recuperar al reiniciar.

## Edición y guardado

Usa el menú contextual del árbol para editar valores y copiar contenidos o rutas. Las plantillas permiten reutilizar las reglas de visibilidad y el estado de expansión. La vista IDE permite editar el texto con números de línea, resaltado de sintaxis y plegado de código. Usa Ctrl/⌘+Z para deshacer y Ctrl/⌘+Shift+Z para rehacer.

Guarda con Ctrl/⌘+S o guarda una copia con Ctrl/⌘+Shift+S. En el escritorio, si el archivo original cambió en disco, puedes conservar tus cambios guardándolos en otro archivo. Al editar JSONL en el árbol se exportan los registros válidos. Usa **Guardar como** para conservar el archivo original si se omitieron líneas al abrirlo.

La versión web también tiene los menús **File**, **Edit**, **View** y **Help** en la parte superior. Para los archivos JSON compatibles con el modo de diseño, **More → Export data classes…** permite previsualizar, copiar y guardar modelos para Java, Kotlin, TypeScript, C#, Python, Go y Rust.

## Archivos grandes

En **Configuración → Rendimiento y memoria → Umbral para archivos grandes** puedes ajustar el umbral. El umbral es configurable y admite 32, 64, 128 o 256 MB. El valor predeterminado es 64 MB. Los archivos que no superan el umbral se procesan en memoria. Por encima del umbral, la aplicación de escritorio crea un índice en disco y carga los datos por páginas en modo de solo lectura. La versión del navegador rechaza esos archivos.

Las ramas con muchos elementos se despliegan por páginas. En los árboles grandes cargados en memoria, el navegador aplaza el dibujo de los nodos fuera de la vista. En los árboles indexados, las hojas alejadas se sustituyen temporalmente por marcadores de posición y se restauran al acercarse de nuevo.

Consulta la [guía de archivos grandes](guides/large-files.md) (en inglés) para ver cómo funciona la paginación, reutilizar índices y gestionar la memoria.

## Historial de estrellas

<a href="https://www.star-history.com/?repos=the-cute-cat%2Fjson-atlas&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
 </picture>
</a>

## Desarrollo y licencia

Para desarrollar la versión web, ejecuta `npm ci` y después `npm run dev`. La [guía de contribución](../CONTRIBUTING.md) describe cómo preparar y probar la versión de escritorio. Consulta el [registro de cambios](../CHANGELOG.md) para conocer las novedades.

Distribuido bajo la licencia [Apache-2.0](../LICENSE).
