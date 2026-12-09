import { ImagePicker } from "../components/ImagePicker";

export function GalleryPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Galería CS2</h1>
        <p className="text-zinc-400">Elegí las imágenes para tu remera. Pronto: editor 3D para diseñarla.</p>
      </div>
      <ImagePicker />
    </div>
  );
}
