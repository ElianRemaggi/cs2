import type { Design } from "@remeras/shared";
import type { Product } from "../lib/api";
import { useImages } from "../lib/images";
import { ShirtViewer } from "./ShirtViewer";

/** Vista 3D girable de una remera del catálogo (solo lectura). */
export function CatalogViewer3D({ product, design }: { product: Product; design: Design }) {
  const images = useImages(design.layers.map((l) => l.imageId));
  if (!product.modelUrl) return null;
  return <ShirtViewer url={product.modelUrl} color={design.color} zones={product.zones} showZones={false} layers={design.layers} images={images} />;
}
