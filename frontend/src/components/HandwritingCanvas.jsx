import { useEffect, useRef, useState } from 'react';
import { Eraser, PenLine, Redo2, Undo2 } from 'lucide-react';

// Logical coordinate space. Strokes are stored in these units so they
// replay identically at any on-screen size.
export const LOGICAL_W = 900;
export const LOGICAL_H = 1100;
export const INK_COLORS = ['#1d2330', '#4338ca'];
export const SIZES = [0.5, 1, 2];

const DEFAULT_INK = INK_COLORS[0];

function widthFor(point, stroke) {
  if (stroke.tool === 'eraser') return 28;
  return (2 + point.p * 4) * (stroke.size ?? 1);
}

function drawStroke(ctx, stroke) {
  const pts = stroke.points;
  if (!pts.length) return;
  const color = stroke.color ?? DEFAULT_INK;
  ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, widthFor(pts[0], stroke) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  for (let i = 1; i < pts.length; i++) {
    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.lineWidth = widthFor(pts[i], stroke);
    ctx.stroke();
  }
}

function render(canvas, strokes) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
  strokes.forEach((s) => drawStroke(ctx, s));
  ctx.globalCompositeOperation = 'source-over';
}

export default function HandwritingCanvas({
  strokes,
  onStrokesChange,
  readOnly = false,
  visibleCount,
  onInput,
  placeholder,
}) {
  const canvasRef = useRef(null);
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState(INK_COLORS[0]);
  const [size, setSize] = useState(1);
  const [live, setLive] = useState(null);
  const [redoStack, setRedoStack] = useState([]);

  const shown = visibleCount ?? strokes.length;
  const drawn = live ? [...strokes.slice(0, shown), live] : strokes.slice(0, shown);

  useEffect(() => {
    if (canvasRef.current) render(canvasRef.current, drawn);
  });

  const toPoint = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((e.clientY - rect.top) / rect.height) * LOGICAL_H,
      // Mouse and most touch input report no pressure, so use a medium value
      p: e.pressure > 0 ? e.pressure : 0.5,
      t: Date.now(),
    };
  };

  const handleDown = (e) => {
    if (readOnly) return;
    onInput?.(e.pointerType, e.pressure);
    e.currentTarget.setPointerCapture(e.pointerId);
    setLive({ tool, color, size, points: [toPoint(e)] });
  };

  const handleMove = (e) => {
    if (!live) return;
    const pt = toPoint(e);
    setLive((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : prev));
  };

  const handleUp = () => {
    if (!live) return;
    const finished = live;
    setLive(null);
    if (finished.points.length) {
      onStrokesChange([...strokes, finished]);
      setRedoStack([]);
    }
  };

  const undo = () => {
    if (!strokes.length) return;
    const last = strokes[strokes.length - 1];
    setRedoStack((r) => [...r, last]);
    onStrokesChange(strokes.slice(0, -1));
  };

  const redo = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    onStrokesChange([...strokes, next]);
  };

  return (
    <div className="hw-stage">
      <canvas
        ref={canvasRef}
        className="hw-canvas"
        width={LOGICAL_W}
        height={LOGICAL_H}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        style={{ cursor: readOnly ? 'default' : 'crosshair' }}
      />

      {!readOnly && strokes.length === 0 && !live && placeholder && (
        <div className="hw-placeholder">{placeholder}</div>
      )}

      {!readOnly && (
        <div className="hw-toolbar" role="toolbar" aria-label="Drawing tools">
          <button
            className={`hw-tool ${tool === 'pen' ? 'on' : ''}`}
            onClick={() => setTool('pen')}
            title="Pen"
          >
            <PenLine size={16} />
          </button>
          <button
            className={`hw-tool ${tool === 'eraser' ? 'on' : ''}`}
            onClick={() => setTool('eraser')}
            title="Eraser"
          >
            <Eraser size={16} />
          </button>
          <span className="hw-div" />
          <button className="hw-tool" onClick={undo} disabled={!strokes.length} title="Undo">
            <Undo2 size={16} />
          </button>
          <button className="hw-tool" onClick={redo} disabled={!redoStack.length} title="Redo">
            <Redo2 size={16} />
          </button>
          <span className="hw-div" />
          <div className="hw-sizes">
            {SIZES.map((s) => (
              <button
                key={s}
                className={size === s ? 'on' : ''}
                onClick={() => setSize(s)}
                title={`Stroke ${s}`}
              >
                {s}
              </button>
            ))}
          </div>
          <span className="hw-div" />
          {INK_COLORS.map((c) => (
            <button
              key={c}
              className={`hw-swatch ${color === c ? 'on' : ''}`}
              style={{ background: c }}
              onClick={() => {
                setColor(c);
                setTool('pen');
              }}
              aria-label="Ink colour"
            />
          ))}
        </div>
      )}
    </div>
  );
}
