# Archivo visual de CS2

Desde esta carpeta ejecutá `npm start` y abrí [la galería local](http://127.0.0.1:4173). Requiere Node.js 20 o superior y funciona sin instalar paquetes.

`npm run repos` clona las cuatro fuentes en la carpeta superior. Requiere Git y acceso a GitHub. Recargá la página después de clonar o generar datos locales.

## Docker Compose

Necesitás Docker con Compose y el proyecto en la misma carpeta que los cuatro clones. Si ya tenés los repositorios al lado de `galeria-cs2`, pasá directamente al comando de arranque. Si estás replicando la instalación desde cero, copiá `galeria-cs2` a la carpeta de trabajo y cloná los repositorios ahí mismo.

Para instalar desde `galeria-cs2.bundle`, transferí el archivo al servidor y clonalo desde la carpeta de trabajo con `git clone /ruta/galeria-cs2.bundle galeria-cs2`.

```sh
git clone --depth 1 https://github.com/ByMykel/CSGO-API.git
git clone --depth 1 https://github.com/ByMykel/counter-strike-image-tracker.git
git clone --depth 1 https://github.com/somespecialone/cs2-items-schema.git
git clone --depth 1 https://github.com/heapyxyz/items-parser.git
```

Desde esa carpeta de trabajo, levantá la galería y abrí [http://127.0.0.1:4174](http://127.0.0.1:4174).

```sh
cd galeria-cs2
docker compose up --build -d
docker compose ps
```

La imagen ejecuta Node.js 24. Compose monta los datos en modo de solo lectura y publica el puerto únicamente en la interfaz local. El puerto 4174 permite usar Docker junto con el servidor de desarrollo del puerto 4173. Si necesitás cambiarlo, definí `GALERIA_PORT` en el entorno o en un archivo `.env` al lado de `compose.yaml`. [Imagen oficial de Node.js](https://hub.docker.com/_/node) · [Montajes de Docker Compose](https://docs.docker.com/reference/compose-file/services/#volumes).

Si Docker corre en otro servidor, ejecutá `ssh -N -L 4174:127.0.0.1:4174 usuario@servidor` desde tu equipo y abrí la misma URL mientras esté activo el túnel.

La vista inicial **Todo** reúne todas las fuentes. Podés comprobar los montajes abriendo [el inventario de archivos](http://127.0.0.1:4174/local.json). Si cambiás los datos de los clones, recargá el navegador. Para aplicar cambios en el código, repetí `docker compose up --build -d`.

```sh
docker compose logs -f galeria
docker compose down
```

## Fuentes

- **Catálogo de ítems.** Lee los JSON en `CSGO-API/public/api/en/` o en el índice público. Seleccioná una categoría para buscar dentro de ella.
- **Rastreador.** Lee `counter-strike-image-tracker/static/images.json` o su versión pública. **Archivos locales** muestra los archivos de imagen presentes bajo `static/`, incluidos PNG, WebP y SVG. El catálogo, el rastreador y el esquema prefieren los archivos locales cuando hay una coincidencia.
- **CS2 Items Schema.** Busca imágenes directas y cruza ítems con el catálogo por identificadores de pintura y arma o por nombre cuando la imagen es inequívoca.
- **Items Parser.** Usa los JSON de `items-parser/output/` cuando están disponibles. Si esa carpeta está vacía, lee las rutas de imagen y los nombres de los archivos de CS2 y CS:GO incluidos en el clon. Busca las imágenes correspondientes en el rastreador y en los archivos locales.
- **Importación.** Acepta JSON con objetos que tengan `name` e `image`, o mapas de rutas a URLs como el índice del rastreador. Los archivos se procesan en el navegador.

Las imágenes con URL externa requieren acceso a su servidor de origen. La interfaz muestra un estado de error cuando una imagen no se puede cargar.
