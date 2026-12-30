import React, { useRef, useState } from "react";
import { OctagonAlert } from "lucide-react";

interface Props {
  disabled?: boolean;
  onTrigger: () => void;
}

export const EmergencyStopButton: React.FC<Props> = ({ disabled, onTrigger }) => {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const HOLD_MS = 1200;

  const startHold = () => {
    if (disabled) return;
    setHolding(true);
    startRef.current = performance.now();
    const tick = () => {
      const pct = Math.min(100, ((performance.now() - startRef.current) / HOLD_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        cancelHold();
        onTrigger();
      } else {
        timerRef.current = requestAnimationFrame(tick);
      }
    };
    timerRef.current = requestAnimationFrame(tick);
  };

  const cancelHold = () => {
    if (timerRef.current !== null) {
      cancelAnimationFrame(timerRef.current);
      timerRef.current = null;
    }
    setHolding(false);
    setProgress(0);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={startHold}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      title="Immediately cuts motors (aircraft will fall). Hold 1.2s to trigger."
      className="relative overflow-hidden gcs-btn bg-red-950/80 border-red-500/80 text-red-200 hover:bg-red-900/80 font-semibold select-none"
    >
      <div
        className="absolute inset-y-0 left-0 bg-red-500/50 transition-none"
        style={{ width: `${progress}%` }}
      />
      <OctagonAlert className="w-4 h-4 relative z-10 text-red-400" />
      <span className="relative z-10">{holding ? "HOLD..." : "E-STOP MOTORS"}</span>
    </button>
  );
};
