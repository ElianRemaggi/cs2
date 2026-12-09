import { useEffect, useState } from "react";
import { imageUrl } from "./api";

const cache = new Map<string, Promise<HTMLImageElement>>();

/** Carga (una sola vez) la imagen del índice; es del mismo origen, así que se puede dibujar en canvas. */
export function loadImage(id: string) {
  let promise = cache.get(id);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => {
        cache.delete(id);
        reject(new Error("No se pudo cargar la imagen " + id));
      };
      img.src = imageUrl(id);
    });
    cache.set(id, promise);
  }
  return promise;
}

/** Imágenes ya cargadas para los ids pedidos; se actualiza a medida que llegan. */
export function useImages(ids: readonly string[]) {
  const [images, setImages] = useState<ReadonlyMap<string, HTMLImageElement>>(new Map());
  const key = [...new Set(ids)].sort().join("|");
  useEffect(() => {
    let alive = true;
    for (const id of key ? key.split("|") : []) {
      loadImage(id).then((img) => {
        if (alive) setImages((prev) => (prev.get(id) === img ? prev : new Map(prev).set(id, img)));
      }, () => {});
    }
    return () => { alive = false; };
  }, [key]);
  return images;
}
