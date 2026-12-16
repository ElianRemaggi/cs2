import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { DesignLayer, ZoneSpec } from "@remeras/shared";
import { imageUrl } from "../lib/api";

type Gesture =
  | { kind: "move"; id: string; startX: number; startY: number; layer: DesignLayer }
  | { kind: "scale"; id: string; startDist: number; layer: DesignLayer }
  | { kind: "rotate"; id: string };

type Props = {
  spec: ZoneSpec;
  color: string;
  layers: readonly DesignLayer[];
  selectedId?: string;
  onSelect: (id?: string) => void;
  /** Cambio en curso de una capa (se ajusta a la zona en el padre) */
  onChange: (layer: DesignLayer) => void;
  onRemove: (id: string) => void;
  /** Ctrl+C / Ctrl+V / Ctrl+D */
  onCopy?: (layer: DesignLayer) => void;
  onPaste?: () => void;
  onDuplicate?: (layer: DesignLayer) => void;
};

/**
 * Vista plana del área imprimible de una zona, a escala. Las capas se arrastran para moverlas,
 * con la esquina se escalan (sin deformar) y con el punto superior se rotan.
 */
export function ZoneEditor({ spec, color, layers, selectedId, onSelect, onChange, onRemove, onCopy, onPaste, onDuplicate }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);

  /** Posición del puntero en cm dentro de la zona. */
  function toCm(event: { clientX: number; clientY: number }) {
    const rect = box.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * spec.widthCm,
      y: ((event.clientY - rect.top) / rect.height) * spec.heightCm,
    };
  }

  function start(event: ReactPointerEvent, layer: DesignLayer, kind: Gesture["kind"]) {
    event.stopPropagation();
    event.preventDefault();
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    // preventDefault evita que el área tome el foco: se lo damos a mano para que anden los atajos
    box.current?.focus({ preventScroll: true });
    onSelect(layer.id);
    const p = toCm(event);
    gesture.current =
      kind === "move" ? { kind, id: layer.id, startX: p.x, startY: p.y, layer }
      : kind === "scale" ? { kind, id: layer.id, startDist: Math.max(0.1, Math.hypot(p.x - layer.x, p.y - layer.y)), layer }
      : { kind, id: layer.id };
  }

  function move(event: ReactPointerEvent) {
    const g = gesture.current;
    const layer = g && layers.find((l) => l.id === g.id);
    if (!g || !layer) return;
    const p = toCm(event);
    if (g.kind === "move") {
      onChange({ ...layer, x: g.layer.x + p.x - g.startX, y: g.layer.y + p.y - g.startY });
    } else if (g.kind === "scale") {
      const factor = Math.hypot(p.x - g.layer.x, p.y - g.layer.y) / g.startDist;
      onChange({ ...layer, widthCm: g.layer.widthCm * factor, heightCm: g.layer.heightCm * factor });
    } else {
      let angle = (Math.atan2(p.y - layer.y, p.x - layer.x) * 180) / Math.PI + 90;
      for (const snap of [-180, -90, 0, 90, 180]) if (Math.abs(angle - snap) < 4) angle = snap;
      onChange({ ...layer, rotation: angle });
    }
  }

  function end() {
    gesture.current = null;
  }

  function onKeyDown(event: KeyboardEvent) {
    const layer = layers.find((l) => l.id === selectedId);
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && key === "v" && onPaste) {
      event.preventDefault();
      return onPaste();
    }
    if (!layer) return;
    if (mod && key === "c" && onCopy) {
      event.preventDefault();
      return onCopy(layer);
    }
    if (mod && key === "d" && onDuplicate) {
      event.preventDefault();
      return onDuplicate(layer);
    }
    const step = event.shiftKey ? 2 : 0.5;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) {
      event.preventDefault();
      onChange({ ...layer, x: layer.x + moves[event.key][0], y: layer.y + moves[event.key][1] });
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      onRemove(layer.id);
    }
  }

  const pct = (cm: number, total: number) => `${(cm / total) * 100}%`;

  const placement = (layer: DesignLayer) => ({
    left: pct(layer.x - layer.widthCm / 2, spec.widthCm),
    top: pct(layer.y - layer.heightCm / 2, spec.heightCm),
    width: pct(layer.widthCm, spec.widthCm),
    height: pct(layer.heightCm, spec.heightCm),
    transform: `rotate(${layer.rotation}deg)`,
  });

  return (
    <div
      ref={box}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={() => onSelect(undefined)}
      aria-label="Área imprimible: arrastrá las imágenes para ubicarlas; flechas para mover, Supr para quitar, Ctrl+C copiar, Ctrl+V pegar, Ctrl+D duplicar"
      className="relative mx-auto touch-none select-none rounded border border-dashed border-accent/70 outline-none focus-visible:ring-2 focus-visible:ring-accent"
      style={{ aspectRatio: `${spec.widthCm} / ${spec.heightCm}`, backgroundColor: color, width: `min(100%, calc(55vh * ${spec.widthCm / spec.heightCm}))` }}
    >
      {/* Imágenes recortadas al área, tal como se imprimen */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {layers.map((layer) => (
          <img key={layer.id} src={imageUrl(layer.imageId)} alt="" draggable={false} className="absolute" style={placement(layer)} />
        ))}
      </div>
      {/* Controles, sin recortar para que las manijas queden siempre accesibles */}
      {layers.map((layer) => {
        const selected = layer.id === selectedId;
        return (
          <div
            key={layer.id}
            onPointerDown={(e) => start(e, layer, "move")}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            className={`absolute cursor-move ${selected ? "outline-2 outline-accent" : "hover:outline hover:outline-white/40"}`}
            style={placement(layer)}
          >
            {selected && (
              <>
                <span
                  title="Escalar"
                  onPointerDown={(e) => start(e, layer, "scale")}
                  onPointerMove={move}
                  onPointerUp={end}
                  className="absolute -right-2 -bottom-2 h-4 w-4 cursor-nwse-resize rounded-sm border-2 border-zinc-950 bg-accent"
                />
                <span className="absolute -top-6 left-1/2 h-6 w-px bg-accent" />
                <span
                  title="Rotar"
                  onPointerDown={(e) => start(e, layer, "rotate")}
                  onPointerMove={move}
                  onPointerUp={end}
                  className="absolute -top-8 left-1/2 h-4 w-4 -translate-x-1/2 cursor-grab rounded-full border-2 border-zinc-950 bg-accent"
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
