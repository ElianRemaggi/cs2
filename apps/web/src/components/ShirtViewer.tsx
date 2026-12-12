import { Suspense, useEffect, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { Center, ContactShadows, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { ZONE_LABELS, ZONES, type DesignLayer, type ProductZones, type ZoneId, type ZoneSpec } from "@remeras/shared";

/** Píxeles de textura por unidad UV (en los modelos CLO, por mm del molde). */
const PX_PER_UNIT = 3;

/** ¿El objeto (o un ancestro) corresponde a la malla del glTF llamada `name`? */
function belongsTo(object: THREE.Object3D, name: string) {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) {
    if (o.name === name || o.name === `${name}_Node` || new RegExp(`^${name}_\\d+$`).test(o.name)) return true;
  }
  return false;
}

/** Textura de una zona: un canvas que cubre exactamente el rectángulo UV imprimible. */
function zoneTexture(spec: ZoneSpec) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(spec.uv.width * PX_PER_UNIT);
  canvas.height = Math.round(spec.uv.height * PX_PER_UNIT);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false; // como las texturas de glTF: v crece hacia abajo
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  // Sin mipmaps: en los niveles chicos el borde transparente desaparece y, con ClampToEdge,
  // las guías del borde se estiraban por toda la prenda como rayas
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.repeat.set(1 / spec.uv.width, 1 / spec.uv.height);
  texture.offset.set(-spec.uv.u / spec.uv.width, -spec.uv.v / spec.uv.height);
  return { canvas, texture };
}

const PAD = 4; // borde transparente: fuera del rectángulo la textura repite el píxel del borde

/** Dibuja la zona: guía opcional y las imágenes en su posición real (cm → px del canvas). */
function drawZone(
  canvas: HTMLCanvasElement, zone: ZoneId, spec: ZoneSpec, layers: readonly DesignLayer[],
  images: ReadonlyMap<string, HTMLImageElement>, guide: "none" | "outline" | "full",
) {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const w = canvas.width - 2 * PAD;
  const h = canvas.height - 2 * PAD;
  const sx = w / spec.widthCm;
  const sy = h / spec.heightCm;

  if (guide !== "none") {
    const line = Math.max(3, canvas.width / 120);
    if (guide === "full") {
      ctx.fillStyle = "rgba(245, 165, 36, 0.12)";
      ctx.fillRect(PAD, PAD, w, h);
    }
    ctx.strokeStyle = "rgba(245, 165, 36, 0.9)";
    ctx.lineWidth = line;
    ctx.setLineDash([line * 4, line * 3]);
    ctx.strokeRect(PAD + line / 2, PAD + line / 2, w - line, h - line);
    ctx.setLineDash([]);
    if (guide === "full") {
      ctx.fillStyle = "rgba(245, 165, 36, 0.95)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `600 ${Math.round(canvas.width / 9)}px system-ui, sans-serif`;
      ctx.fillText(ZONE_LABELS[zone], canvas.width / 2, canvas.height / 2 - canvas.width / 14);
      ctx.font = `${Math.round(canvas.width / 13)}px system-ui, sans-serif`;
      ctx.fillText(`${spec.widthCm} × ${spec.heightCm} cm`, canvas.width / 2, canvas.height / 2 + canvas.width / 10);
    }
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD, PAD, w, h);
  ctx.clip();
  for (const layer of layers) {
    const img = images.get(layer.imageId);
    if (layer.zone !== zone || !img) continue;
    ctx.save();
    ctx.translate(PAD + layer.x * sx, PAD + layer.y * sy);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    ctx.drawImage(img, (-layer.widthCm * sx) / 2, (-layer.heightCm * sy) / 2, layer.widthCm * sx, layer.heightCm * sy);
    ctx.restore();
  }
  ctx.restore();
}

type ViewerProps = {
  url: string;
  color: string;
  zones: ProductZones;
  showZones: boolean;
  layers?: readonly DesignLayer[];
  images?: ReadonlyMap<string, HTMLImageElement>;
  /** Zona que se está editando: se resalta aunque las guías estén ocultas */
  activeZone?: ZoneId;
  /** Recibe el canvas de WebGL (para sacar miniaturas) */
  onCanvas?: (canvas: HTMLCanvasElement) => void;
  /** Sin controles para girar: vistas de solo lectura */
  interactive?: boolean;
};

const NO_LAYERS: readonly DesignLayer[] = [];
const NO_IMAGES: ReadonlyMap<string, HTMLImageElement> = new Map();

function Shirt({ url, color, zones, showZones, layers = NO_LAYERS, images = NO_IMAGES, activeZone }: ViewerProps) {
  const { scene } = useGLTF(url, false, false);
  const fabric = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, side: THREE.FrontSide }), []);
  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.material = fabric;
      }
    });
    return clone;
  }, [scene, fabric]);

  // Una capa transparente por zona, superpuesta a la tela con la misma geometría
  const overlays = useMemo(() => {
    const list: { zone: ZoneId; spec: ZoneSpec; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; meshes: THREE.Mesh[] }[] = [];
    for (const zone of ZONES) {
      const spec = zones[zone];
      if (!spec) continue;
      const targets: THREE.Mesh[] = [];
      model.traverse((o) => {
        if (o instanceof THREE.Mesh && !o.userData.overlay && spec.meshes.some((name) => belongsTo(o, name))) targets.push(o);
      });
      const { canvas, texture } = zoneTexture(spec);
      const material = new THREE.MeshStandardMaterial({
        map: texture, transparent: true, depthWrite: false, roughness: 0.85,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.FrontSide,
      });
      const meshes = targets.map((target) => {
        const overlay = new THREE.Mesh(target.geometry, material);
        overlay.userData.overlay = true;
        overlay.renderOrder = 1;
        target.add(overlay);
        return overlay;
      });
      list.push({ zone, spec, canvas, texture, meshes });
    }
    return list;
  }, [model, zones]);

  useEffect(() => () => overlays.forEach((o) => {
    o.meshes.forEach((m) => m.removeFromParent());
    o.texture.dispose();
  }), [overlays]);

  useEffect(() => {
    fabric.color.set(color);
  }, [fabric, color]);

  useEffect(() => {
    for (const o of overlays) {
      const hasLayers = layers.some((l) => l.zone === o.zone);
      const guide = showZones ? (hasLayers ? "outline" : "full") : o.zone === activeZone ? "outline" : "none";
      drawZone(o.canvas, o.zone, o.spec, layers, images, guide);
      o.texture.needsUpdate = true;
    }
  }, [overlays, showZones, layers, images, activeZone]);

  return <primitive object={model} />;
}

export function ShirtViewer({ onCanvas, interactive = true, ...props }: ViewerProps) {
  return (
    <Canvas
      camera={{ position: [0, 0.05, 1.5], fov: 35 }}
      dpr={[1, 2]}
      gl={{ preserveDrawingBuffer: !!onCanvas }}
      onCreated={({ gl }) => onCanvas?.(gl.domElement)}
    >
      <color attach="background" args={["#18181b"]} />
      <hemisphereLight args={["#ffffff", "#3f3f46", 1.1]} />
      <directionalLight position={[1.5, 2, 2]} intensity={1.6} />
      <directionalLight position={[-2, 1, -1.5]} intensity={0.6} />
      <Suspense fallback={null}>
        <Center>
          <Shirt {...props} />
        </Center>
        <ContactShadows position={[0, -0.38, 0]} opacity={0.4} scale={2} blur={2.5} />
      </Suspense>
      <OrbitControls enablePan={false} enabled={interactive} minDistance={0.7} maxDistance={2.5} />
    </Canvas>
  );
}
