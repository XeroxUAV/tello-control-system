import React, { useRef, useState } from "react";

interface Props {
  label: string;
  onChange: (x: number, y: number) => void;
  deadzone?: number;
}

export const VirtualJoystick: React.FC<Props> = ({ label, onChange, deadzone = 0.08 }) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activeRef = useRef(false);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width / 2 - 20;
    let dx = (clientX - cx) / maxR;
    let dy = (clientY - cy) / maxR;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      dx /= dist;
      dy /= dist;
    }
    setKnob({ x: dx, y: dy });
    const applyDz = (v: number) => (Math.abs(v) < deadzone ? 0 : Math.round(v * 100));
    onChange(applyDz(dx), applyDz(-dy));
  };

  const reset = () => {
    activeRef.current = false;
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      <div
        ref={padRef}
        onPointerDown={(e) => {
          activeRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!activeRef.current) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={reset}
        onPointerCancel={reset}
        className="relative w-32 h-32 rounded-full bg-[#091120] border border-cyan-500/30 shadow-inner touch-none cursor-crosshair flex items-center justify-center"
      >
        <div className="absolute inset-4 rounded-full border border-dashed border-slate-700/60" />
        <div className="absolute w-full h-px bg-slate-800/70" />
        <div className="absolute h-full w-px bg-slate-800/70" />
        <div
          className="w-11 h-11 rounded-full bg-gradient-to-br from-cyan-400/40 to-blue-600/40 border border-cyan-300/70 shadow-lg transition-transform duration-75"
          style={{
            transform: `translate(${knob.x * 40}px, ${knob.y * 40}px)`,
          }}
        />
      </div>
      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
        {label} ({Math.round(knob.x * 100)}, {Math.round(-knob.y * 100)})
      </div>
    </div>
  );
};
