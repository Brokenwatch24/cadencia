# Biblioteca de estilos de la comunidad

Los archivos de [`estilos/`](estilos) aparecen en Cadencia, en el panel **Estilos → Comunidad en línea**, para todo el que use la app. Cada uno es un archivo `.estilo`: un JSON pequeño que describe *cómo se ve* un video, nunca su contenido.

## Qué guarda un estilo

| Parte | Qué incluye |
|---|---|
| Textos | Tipografía, peso, colores, contorno, sombra y animación de títulos, subtítulos y rótulos |
| Subtítulos | Palabras por línea, altura y si resaltan la palabra activa (karaoke) |
| Color | Exposición, contraste, saturación y temperatura |
| Transiciones | Tipo y duración |
| Zooms | Zooms de énfasis |
| Receta | Instrucciones en texto para Claude («quita silencios de más de 0,3 s, cortes en los golpes…») |

Un estilo **no incluye** videos, audios, imágenes, rutas de tu PC ni llaves. La comprobación automática rechaza cualquier archivo que lo intente.

## Publicar tu estilo

### Desde la app (lo más fácil)

1. Edita un proyecto hasta que te guste cómo se ve.
2. En **Estilos**, pulsa **Crear** y ponle nombre y descripción. Si quieres, escribe también la receta para Claude.
3. En la tarjeta de tu estilo pulsa el botón del **globo**. Se abre GitHub con el archivo ya escrito.
4. Pulsa **Commit changes** o **Propose changes**. Si no tienes permisos en el repositorio, GitHub crea una copia (fork) y una propuesta (pull request) automáticamente.

### A mano

Sube tu `.estilo` a `comunidad/estilos/` con un pull request (no hace falta tocar `indice.json`: se actualiza solo al aprobarse). Debe cumplir esto:

- Nombre del archivo en minúsculas, sin espacios ni tildes: `mi-estilo-ab12.estilo`.
- `"format": "cadencia.estilo"`, un `id` único, un `name` (máx. 60 caracteres) y un `accent` en formato `#rrggbb`.
- Menos de 64 KB.

Comprueba tu archivo antes de enviarlo con:

```powershell
npx tsx scripts/validar-estilos.ts
```

## Qué estilos aceptamos

- Hechos por ti, o con permiso de quien los hizo.
- Con un nombre y una descripción que expliquen para qué sirven («para recetas», «para podcast en vertical»…).
- Sin nombres de marcas ajenas ni contenido ofensivo.
- Distintos de los que ya hay; si es una variación, cuéntalo en la descripción.

Al publicar un estilo aceptas las condiciones de [CONTRIBUTING.md](../CONTRIBUTING.md#derechos-sobre-tu-contribución).

## ¿Prefieres compartir solo con tu equipo?

En **Estilos → Tu nombre de autor y carpeta compartida** puedes conectar una carpeta de Google Drive, Dropbox, OneDrive o de red. Los estilos que publiques ahí solo los verá quien tenga acceso a esa carpeta.
