import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Battery,
  Camera,
  CheckCircle2,
  Cpu,
  Gamepad2,
  Gauge,
  Keyboard,
  LayoutDashboard,
  Maximize2,
  Pause,
  PlaneLanding,
  PlaneTakeoff,
  Radio,
  Settings,
  Square,
  Terminal,
  Trash2,
  Video,
  VideoOff,
  Wifi,
} from "lucide-react";

import { ArtificialHorizon } from "./components/ArtificialHorizon";
import { EmergencyStopButton } from "./components/EmergencyStopButton";
import { VirtualJoystick } from "./components/VirtualJoystick";
import { api } from "./services/api";
import type {
  AppConfig,
  DroneModel,
  LogEntry,
  SystemStatus,
} from "./types/gcs";

type TabId = "dashboard" | "logs" | "settings";

const OWNER_ID = `gcs-web-${Math.random().toString(36).slice(2, 8)}`;

const formatNum = (v: number | null | undefined, suffix = "") =>
  v === null || v === undefined ? "N/A" : `${v}${suffix}`;

const formatDuration = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
};

const FLIGHT_KEYS = new Set([
  "w",
  "s",
  "a",
  "d",
  "r",
  "f",
  "q",
  "e",
  "arrowup",
  "arrowdown",
  "arrowleft",
  "arrowright",
  " ",
  "escape",
]);

export default function App() {
  const [tab, setTab] = useState<TabId>("dashboard");
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [selectedModel, setSelectedModel] = useState<DroneModel>("tello_standard_sdk20");
  const [showHud, setShowHud] = useState(true);
  const [keyboardEnabled, setKeyboardEnabled] = useState(true);
  const [gamepadEnabled, setGamepadEnabled] = useState(true);
  const [gamepadName, setGamepadName] = useState<string | null>(null);
  const [kbSpeed, setKbSpeed] = useState(60);
  const [activeKeys, setActiveKeys] = useState<string[]>([]);
  const [rc, setRc] = useState({ a: 0, b: 0, c: 0, d: 0 });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logFilter, setLogFilter] = useState<"all" | "info" | "warning" | "critical">("all");
  const [logQuery, setLogQuery] = useState("");
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const activeKeysRef = useRef<Set<string>>(new Set());
  const rcLoopRef = useRef<number | null>(null);
  const prevButtonsRef = useRef<boolean[]>([false, false, false, false]);
  const gpWasActiveRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3000);
  }, []);

  // WebSocket live status subscription + low-latency RC channel
  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: number | null = null;
    let closed = false;

    const connectWs = () => {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;
      ws.onopen = () => setWsConnected(true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "status_update") {
            setStatus(msg.payload as SystemStatus);
          }
        } catch {
          // ignore malformed packet
        }
      };
      ws.onclose = () => {
        setWsConnected(false);
        if (wsRef.current === ws) wsRef.current = null;
        if (!closed) {
          timer = window.setTimeout(connectWs, 1500);
        }
      };
      ws.onerror = () => ws?.close();
    };

    connectWs();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      ws?.close();
    };
  }, []);

  // Initial config & logs fetch
  useEffect(() => {
    api.getConfig().then(setConfig).catch(() => {});
    api.getLogs().then((r) => setLogs(r.logs)).catch(() => {});
  }, []);

  // Refresh logs only when viewing Console tab
  useEffect(() => {
    if (tab !== "logs") return;
    api.getLogs().then((r) => setLogs(r.logs)).catch(() => {});
    const id = window.setInterval(() => {
      api.getLogs().then((r) => setLogs(r.logs)).catch(() => {});
    }, 1500);
    return () => clearInterval(id);
  }, [tab]);

  const connected =
    status !== null &&
    status.connection_state !== "disconnected" &&
    status.connection_state !== "error";

  const transmitRC = useCallback(
    (a: number, b: number, c: number, d: number) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "rc", a, b, c, d, owner_id: OWNER_ID }));
      } else {
        api.sendRC(a, b, c, d, OWNER_ID).catch(() => {});
      }
    },
    []
  );

  const sendNeutralRc = useCallback(() => {
    setRc({ a: 0, b: 0, c: 0, d: 0 });
    if (connected) {
      transmitRC(0, 0, 0, 0);
    }
  }, [connected, transmitRC]);

  // Continuous keyboard flight control with keep-alive loop & blur safety release
  useEffect(() => {
    const stopLoop = () => {
      if (rcLoopRef.current !== null) {
        window.clearInterval(rcLoopRef.current);
        rcLoopRef.current = null;
      }
    };

    if (!keyboardEnabled || !connected) {
      activeKeysRef.current.clear();
      setActiveKeys([]);
      stopLoop();
      return;
    }

    const computeRc = () => {
      const k = activeKeysRef.current;
      const spd = kbSpeed;
      const a = (k.has("d") ? spd : 0) - (k.has("a") ? spd : 0);
      const b = (k.has("w") ? spd : 0) - (k.has("s") ? spd : 0);
      const up = k.has("r") || k.has("arrowup");
      const down = k.has("f") || k.has("arrowdown");
      const c = (up ? spd : 0) - (down ? spd : 0);
      const cw = k.has("e") || k.has("arrowright");
      const ccw = k.has("q") || k.has("arrowleft");
      const d = (cw ? spd : 0) - (ccw ? spd : 0);
      return { a, b, c, d };
    };

    const sendCurrentRc = () => {
      const next = computeRc();
      setRc(next);
      transmitRC(next.a, next.b, next.c, next.d);
    };

    const ensureLoop = () => {
      if (rcLoopRef.current !== null) return;
      const intervalMs = Math.max(35, Math.round(1000 / (config?.rc_rate_hz ?? 15)));
      rcLoopRef.current = window.setInterval(() => {
        if (activeKeysRef.current.size === 0) {
          stopLoop();
          return;
        }
        sendCurrentRc();
      }, intervalMs);
    };

    const onDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) return;
      const key = e.key.toLowerCase();
      if (!FLIGHT_KEYS.has(key)) return;
      e.preventDefault();

      if (key === " " || key === "escape") {
        activeKeysRef.current.clear();
        setActiveKeys([]);
        stopLoop();
        sendNeutralRc();
        if (key === " ") api.sendCommand({ command: "stop", owner_id: OWNER_ID }).catch(() => {});
        return;
      }

      if (!activeKeysRef.current.has(key)) {
        activeKeysRef.current.add(key);
        setActiveKeys(Array.from(activeKeysRef.current));
        sendCurrentRc();
        ensureLoop();
      }
    };

    const onUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (activeKeysRef.current.delete(key)) {
        setActiveKeys(Array.from(activeKeysRef.current));
        if (activeKeysRef.current.size === 0) {
          stopLoop();
          sendNeutralRc();
        } else {
          sendCurrentRc();
        }
      }
    };

    const onBlur = () => {
      if (activeKeysRef.current.size > 0) {
        activeKeysRef.current.clear();
        setActiveKeys([]);
        stopLoop();
        sendNeutralRc();
      }
    };

    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      stopLoop();
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [keyboardEnabled, connected, kbSpeed, config?.rc_rate_hz, sendNeutralRc, transmitRC]);

  // Xbox / Gamepad connection detection
  useEffect(() => {
    const syncGamepad = () => {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
      const first = pads.find((p): p is Gamepad => p !== null && p.connected);
      setGamepadName(first ? first.id : null);
    };
    syncGamepad();
    const onConnect = (e: GamepadEvent) => setGamepadName(e.gamepad.id);
    const onDisconnect = () => {
      syncGamepad();
      if (gpWasActiveRef.current) {
        gpWasActiveRef.current = false;
        sendNeutralRc();
      }
    };
    window.addEventListener("gamepadconnected", onConnect);
    window.addEventListener("gamepaddisconnected", onDisconnect);
    return () => {
      window.removeEventListener("gamepadconnected", onConnect);
      window.removeEventListener("gamepaddisconnected", onDisconnect);
    };
  }, [sendNeutralRc]);

  // Xbox / Gamepad continuous RC & button polling
  useEffect(() => {
    if (!gamepadEnabled || !connected) {
      if (gpWasActiveRef.current) {
        gpWasActiveRef.current = false;
        sendNeutralRc();
      }
      return;
    }

    const DEADZONE = 0.12;
    const applyDeadzone = (v: number) => {
      if (Math.abs(v) < DEADZONE) return 0;
      const sign = v < 0 ? -1 : 1;
      return (sign * (Math.abs(v) - DEADZONE)) / (1 - DEADZONE);
    };

    const intervalMs = Math.max(35, Math.round(1000 / (config?.rc_rate_hz ?? 15)));
    const id = window.setInterval(() => {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
      const gp = pads.find((p): p is Gamepad => p !== null && p.connected);
      if (!gp) return;

      if (!gamepadName) setGamepadName(gp.id);

      // Edge-triggered Xbox buttons: A(0)=Takeoff, B(1)=Land, X(2)=Hover, Y(3)=Camera
      const btns = [0, 1, 2, 3].map((i) => Boolean(gp.buttons[i]?.pressed));
      const prev = prevButtonsRef.current;
      if (btns[0] && !prev[0] && !status?.is_flying) {
        api.sendCommand({ command: "takeoff", owner_id: OWNER_ID }).then((r) => {
          showToast(r.ok ? "Xbox [A]: Takeoff" : `Blocked: ${r.message}`);
        });
      }
      if (btns[1] && !prev[1]) {
        api.sendCommand({ command: "land", owner_id: OWNER_ID }).then((r) => {
          showToast(r.ok ? "Xbox [B]: Land" : `Blocked: ${r.message}`);
        });
      }
      if (btns[2] && !prev[2]) {
        sendNeutralRc();
        api.sendCommand({ command: "stop", owner_id: OWNER_ID }).then((r) => {
          showToast(r.ok ? "Xbox [X]: Hover / Stop" : `Blocked: ${r.message}`);
        });
      }
      if (btns[3] && !prev[3]) {
        const nextCam = status?.video.streaming ? "streamoff" : "streamon";
        api.sendCommand({ command: nextCam, owner_id: OWNER_ID }).then((r) => {
          showToast(r.ok ? `Xbox [Y]: ${nextCam}` : `Blocked: ${r.message}`);
        });
      }
      prevButtonsRef.current = btns;

      // Keyboard takes priority if keys are currently held
      if (activeKeysRef.current.size > 0) return;

      // Mode 2 RC: Left Stick (Yaw / Throttle), Right Stick (Roll / Pitch)
      const yaw = Math.round(applyDeadzone(gp.axes[0] ?? 0) * kbSpeed);
      const thr = Math.round(applyDeadzone(-(gp.axes[1] ?? 0)) * kbSpeed);
      const roll = Math.round(applyDeadzone(gp.axes[2] ?? 0) * kbSpeed);
      const pit = Math.round(applyDeadzone(-(gp.axes[3] ?? 0)) * kbSpeed);

      const active = roll !== 0 || pit !== 0 || thr !== 0 || yaw !== 0;
      if (active) {
        gpWasActiveRef.current = true;
        setRc({ a: roll, b: pit, c: thr, d: yaw });
        transmitRC(roll, pit, thr, yaw);
      } else if (gpWasActiveRef.current) {
        gpWasActiveRef.current = false;
        sendNeutralRc();
      }
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [
    gamepadEnabled,
    gamepadName,
    connected,
    kbSpeed,
    config?.rc_rate_hz,
    status?.is_flying,
    status?.video.streaming,
    sendNeutralRc,
    transmitRC,
    showToast,
  ]);

  const handleConnect = async () => {
    const res = await api.connect(selectedModel, config?.drone_ip);
    showToast(res.ok ? "Connected to Tello" : `Error: ${res.message}`);
  };

  const handleDisconnect = async () => {
    await api.disconnect();
    showToast("Disconnected from drone");
  };

  const cmd = async (command: string, extra: Record<string, unknown> = {}) => {
    const res = await api.sendCommand({ command, owner_id: OWNER_ID, ...extra });
    showToast(res.ok ? `CMD ${command}: ${res.message}` : `Blocked: ${res.message}`);
  };

  const t = status?.telemetry;
  const batColor =
    t?.battery == null
      ? "text-slate-400"
      : t.battery <= 15
      ? "text-red-400"
      : t.battery <= 25
      ? "text-amber-400"
      : "text-emerald-400";

  const stateColor: Record<string, string> = {
    disconnected: "bg-slate-700/60 text-slate-300 border-slate-600",
    connecting: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    connected: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    streaming: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
    flying: "bg-blue-500/25 text-blue-200 border-blue-400/50",
    landing: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    connection_lost: "bg-red-500/25 text-red-200 border-red-500/50",
    error: "bg-red-500/25 text-red-200 border-red-500/50",
  };

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "dashboard", label: "Flight Deck", icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: "logs", label: "Console", icon: <Terminal className="w-4 h-4" /> },
    { id: "settings", label: "Settings", icon: <Settings className="w-4 h-4" /> },
  ];

  const isKeyActive = (keys: string[]) => keys.some((k) => activeKeys.includes(k));

  const KeyCap = ({
    label,
    sub,
    keys,
  }: {
    label: string;
    sub: string;
    keys: string[];
  }) => {
    const active = isKeyActive(keys);
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-lg border px-2 py-1.5 font-mono transition-colors ${
          active
            ? "bg-cyan-500/30 border-cyan-400 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.35)]"
            : "bg-slate-900/80 border-slate-700/80 text-slate-300"
        }`}
      >
        <span className="text-xs font-bold leading-none">{label}</span>
        <span className="text-[9px] text-slate-400 mt-1 leading-none">{sub}</span>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-obsidian text-slate-100">
      {/* TOP NAVIGATION BAR */}
      <header className="h-14 shrink-0 border-b border-[#192640] bg-[#080d18]/95 backdrop-blur-md px-3 lg:px-5 flex items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400/25 to-blue-600/25 border border-cyan-400/40 flex items-center justify-center">
            <Radio className="w-4 h-4 text-cyan-300" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-wider text-white leading-none">
              TELLO <span className="text-cyan-400">GCS</span>
            </div>
            <div className="text-[10px] font-mono text-slate-400 tracking-wider">
              REAL DRONE CONTROL
            </div>
          </div>

          <span
            className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase border ${
              stateColor[status?.connection_state ?? "disconnected"]
            }`}
          >
            {status?.connection_state ?? "disconnected"}
          </span>
        </div>

        {/* Center telemetry summary */}
        <div className="hidden xl:flex items-center gap-5 font-mono text-xs">
          <div className="flex items-center gap-1.5">
            <Battery className={`w-4 h-4 ${batColor}`} />
            <span className={batColor}>{formatNum(t?.battery, "%")}</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-300">
            <Wifi className="w-4 h-4 text-cyan-400" />
            <span>{formatNum(t?.wifi_snr, " dB")}</span>
          </div>
          <div className="text-slate-300">
            ALT <span className="text-cyan-300">{formatNum(t?.height_cm, " cm")}</span>
          </div>
          <div className="text-slate-300">
            TIME <span className="text-white">{formatDuration(status?.flight_duration_s ?? 0)}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span
              className={`w-2 h-2 rounded-full ${wsConnected ? "bg-emerald-400" : "bg-red-500"}`}
            />
            {wsConnected ? "WS LIVE" : "OFFLINE"}
          </div>
        </div>

        {/* Connection controls */}
        <div className="flex items-center gap-2">
          {!connected && (
            <>
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value as DroneModel)}
                className="hidden sm:block bg-[#0e172a] border border-[#223454] rounded-lg px-2 py-1.5 text-xs font-mono text-slate-200"
              >
                <option value="tello_standard_sdk20">Tello SDK 2.0</option>
                <option value="tello_standard_sdk13">Tello SDK 1.3</option>
                <option value="tello_edu_sdk20">Tello EDU</option>
              </select>
              <button onClick={handleConnect} className="gcs-btn-primary">
                Connect
              </button>
            </>
          )}
          {connected && (
            <button onClick={handleDisconnect} className="gcs-btn-neutral">
              Disconnect
            </button>
          )}
        </div>
      </header>

      {/* Active Safety Alert Banner */}
      {status?.alerts && status.alerts.length > 0 && (
        <div className="bg-amber-950/70 border-b border-amber-500/40 px-4 py-1.5 flex items-center gap-3 text-xs font-mono text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{status.alerts[0].message}</span>
        </div>
      )}

      {/* Toast Notification */}
      {notice && (
        <div className="fixed bottom-16 md:bottom-5 right-5 z-50 gcs-panel px-3.5 py-2 text-xs font-mono text-cyan-200 border-cyan-500/50 shadow-xl">
          {notice}
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        {/* DESKTOP SIDEBAR RAIL */}
        <aside className="hidden md:flex w-44 shrink-0 flex-col border-r border-[#192640] bg-[#070c16] p-2 gap-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                tab === item.id
                  ? "bg-cyan-500/15 text-cyan-200 border border-cyan-400/30"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}

          <div className="mt-auto pt-3 border-t border-[#192640] px-2 space-y-1.5 text-[10px] font-mono text-slate-400">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1">
                <Keyboard className="w-3 h-3" /> KB
              </span>
              <span className={keyboardEnabled ? "text-emerald-400" : "text-slate-500"}>
                {keyboardEnabled ? "ACTIVE" : "OFF"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1">
                <Gamepad2 className="w-3 h-3" /> PAD
              </span>
              <span className={gamepadName && gamepadEnabled ? "text-emerald-400" : "text-slate-500"}>
                {gamepadName ? (gamepadEnabled ? "READY" : "OFF") : "NONE"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>RC OUT</span>
              <span className="text-cyan-300">
                {rc.a}/{rc.b}/{rc.c}/{rc.d}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1">
                <Cpu className="w-3 h-3" /> SDK
              </span>
              <span className="text-cyan-300">{status?.capabilities.sdk_version ?? "—"}</span>
            </div>
          </div>
        </aside>

        {/* MAIN CONTENT AREA */}
        <main className="flex-1 overflow-y-auto p-3 lg:p-4 pb-20 md:pb-5">
          {tab === "dashboard" && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 lg:gap-4">
              {/* Primary Camera, Actions & Keyboard Control */}
              <div className="xl:col-span-8 flex flex-col gap-3">
                {/* Live Camera Feed */}
                <div
                  ref={videoRef}
                  className="relative w-full aspect-video max-h-[62vh] bg-[#04070d] rounded-xl overflow-hidden border border-[#1d2c48] flex items-center justify-center"
                >
                  {status?.video.streaming ? (
                    <img
                      src="/api/video/mjpeg"
                      alt="Live Tello camera feed"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-slate-500">
                      <VideoOff className="w-10 h-10 opacity-40" />
                      <div className="text-xs font-mono uppercase tracking-widest">
                        {connected ? "Video Stream Off (Battery Saver)" : "No Drone Connected"}
                      </div>
                      {connected && (
                        <button onClick={() => cmd("streamon")} className="gcs-btn-primary mt-1">
                          <Video className="w-3.5 h-3.5" /> Start Camera
                        </button>
                      )}
                    </div>
                  )}

                  {/* Minimal Flight HUD Overlay */}
                  {showHud && status?.video.streaming && (
                    <div className="pointer-events-none absolute inset-0">
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-12">
                        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-cyan-400/50" />
                        <div className="absolute top-1/2 left-0 right-0 h-px bg-cyan-400/50" />
                        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full border border-cyan-300/70" />
                      </div>
                      <div className="absolute top-3 right-3 flex items-center gap-2 text-[11px] font-mono bg-black/55 px-2.5 py-1 rounded border border-white/10">
                        <span className="text-cyan-300">{status.video.fps.toFixed(1)} FPS</span>
                        <span className="text-slate-400">|</span>
                        <span className={batColor}>{formatNum(t?.battery, "%")}</span>
                        <span className="text-slate-400">|</span>
                        <span className="text-slate-200">{formatNum(t?.height_cm, "cm")}</span>
                      </div>
                      {status.video.recording && (
                        <div className="absolute top-3 left-3 flex items-center gap-1.5 text-[11px] font-mono bg-red-950/80 text-red-200 px-2.5 py-1 rounded border border-red-500/50">
                          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                          REC {formatDuration(status.video.recording_duration_s)}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Live Keyboard & Xbox Status Pill on Video */}
                  <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-2 text-[11px] font-mono bg-black/65 px-2.5 py-1 rounded border border-white/10">
                    <Keyboard className="w-3.5 h-3.5 text-cyan-400" />
                    <span className={keyboardEnabled && connected ? "text-emerald-300" : "text-slate-400"}>
                      {keyboardEnabled ? (connected ? "KB READY" : "KB ARMED") : "KB OFF"}
                    </span>
                    {gamepadName && (
                      <>
                        <span className="text-slate-500">|</span>
                        <Gamepad2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span className={gamepadEnabled ? "text-emerald-300" : "text-slate-400"}>
                          {gamepadEnabled ? "XBOX" : "PAD OFF"}
                        </span>
                      </>
                    )}
                    <span className="text-slate-500">|</span>
                    <span className="text-cyan-300">SPD {kbSpeed}%</span>
                    {activeKeys.length > 0 && (
                      <>
                        <span className="text-slate-500">|</span>
                        <span className="text-amber-300 uppercase">
                          {activeKeys.map((k) => (k === " " ? "SPACE" : k.replace("arrow", ""))).join("+")}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Bottom quick camera bar */}
                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                    <button
                      onClick={() => setShowHud((v) => !v)}
                      className="gcs-btn bg-black/60 border-white/15 text-slate-200 hover:bg-black/80 py-1 px-2 text-[11px]"
                    >
                      HUD {showHud ? "ON" : "OFF"}
                    </button>
                    <button
                      disabled={!status?.video.streaming}
                      onClick={async () => {
                        const res = await api.takeSnapshot();
                        showToast(`Snapshot saved: ${res.filename}`);
                      }}
                      className="gcs-btn bg-black/60 border-white/15 text-slate-200 hover:bg-black/80 py-1 px-2 text-[11px]"
                    >
                      <Camera className="w-3.5 h-3.5" /> Snap
                    </button>
                    <button
                      disabled={!status?.video.streaming}
                      onClick={async () => {
                        if (status?.video.recording) {
                          const res = await api.stopRecording();
                          showToast(`Recording saved: ${res.filename}`);
                        } else {
                          await api.startRecording();
                          showToast("Local recording started");
                        }
                      }}
                      className={`gcs-btn py-1 px-2 text-[11px] ${
                        status?.video.recording
                          ? "bg-red-600/70 border-red-400 text-white"
                          : "bg-black/60 border-white/15 text-slate-200"
                      }`}
                    >
                      {status?.video.recording ? <Square className="w-3 h-3" /> : <Video className="w-3.5 h-3.5" />}
                      {status?.video.recording ? "Stop" : "Rec"}
                    </button>
                    <button
                      onClick={() => videoRef.current?.requestFullscreen?.()}
                      className="gcs-btn bg-black/60 border-white/15 text-slate-200 hover:bg-black/80 py-1 px-2"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Flight Action Strip */}
                <div className="gcs-panel p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      disabled={!connected || status?.is_flying}
                      onClick={() => cmd("takeoff")}
                      className="gcs-btn-primary"
                    >
                      <PlaneTakeoff className="w-4 h-4" /> Takeoff
                    </button>
                    <button
                      disabled={!connected}
                      onClick={() => cmd("land")}
                      className="gcs-btn-warn"
                    >
                      <PlaneLanding className="w-4 h-4" /> Land
                    </button>
                    <button
                      disabled={!connected}
                      onClick={() => {
                        sendNeutralRc();
                        cmd("stop");
                      }}
                      className="gcs-btn-neutral"
                    >
                      <Pause className="w-4 h-4" /> Stop / Hover
                    </button>
                    <button
                      disabled={!connected}
                      onClick={() => cmd(status?.video.streaming ? "streamoff" : "streamon")}
                      className={status?.video.streaming ? "gcs-btn-neutral" : "gcs-btn-primary"}
                      title="Turn camera stream off when not needed to save battery"
                    >
                      {status?.video.streaming ? (
                        <>
                          <VideoOff className="w-4 h-4" /> Camera Off
                        </>
                      ) : (
                        <>
                          <Video className="w-4 h-4" /> Camera On
                        </>
                      )}
                    </button>
                  </div>
                  <EmergencyStopButton
                    disabled={!connected}
                    onTrigger={() => cmd("emergency", { confirmed: true })}
                  />
                </div>

                {/* Main-Page Keyboard Flight Control Panel */}
                <div className="gcs-panel p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Keyboard className="w-4 h-4 text-cyan-400" />
                      <span className="text-xs font-semibold tracking-wide">
                        Keyboard Flight Control
                      </span>
                      <button
                        onClick={() => setKeyboardEnabled((v) => !v)}
                        className={`px-2.5 py-0.5 rounded text-[11px] font-mono border ${
                          keyboardEnabled
                            ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                            : "bg-slate-800 border-slate-600 text-slate-400"
                        }`}
                      >
                        {keyboardEnabled ? "ON" : "OFF"}
                      </button>
                    </div>

                    {/* Speed Presets + Slider */}
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                      <span className="text-slate-400">Speed:</span>
                      {[
                        { label: "Slow", val: 35 },
                        { label: "Normal", val: 60 },
                        { label: "Fast", val: 85 },
                      ].map((p) => (
                        <button
                          key={p.label}
                          onClick={() => setKbSpeed(p.val)}
                          className={`px-2 py-0.5 rounded border text-[11px] ${
                            kbSpeed === p.val
                              ? "bg-cyan-500/25 border-cyan-400 text-cyan-200"
                              : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                      <input
                        type="range"
                        min={15}
                        max={100}
                        step={5}
                        value={kbSpeed}
                        onChange={(e) => setKbSpeed(Number(e.target.value))}
                        className="w-20 accent-cyan-400"
                      />
                      <span className="text-cyan-300 w-9 text-right">{kbSpeed}%</span>
                    </div>
                  </div>

                  {/* Visual Keycaps */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-9 gap-2">
                    <KeyCap label="W" sub="Forward" keys={["w"]} />
                    <KeyCap label="S" sub="Back" keys={["s"]} />
                    <KeyCap label="A" sub="Left" keys={["a"]} />
                    <KeyCap label="D" sub="Right" keys={["d"]} />
                    <KeyCap label="R / ↑" sub="Up" keys={["r", "arrowup"]} />
                    <KeyCap label="F / ↓" sub="Down" keys={["f", "arrowdown"]} />
                    <KeyCap label="Q / ←" sub="Yaw CCW" keys={["q", "arrowleft"]} />
                    <KeyCap label="E / →" sub="Yaw CW" keys={["e", "arrowright"]} />
                    <KeyCap label="SPACE" sub="Hover" keys={[" "]} />
                  </div>

                  {/* Xbox / Gamepad Flight Control Strip */}
                  <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Gamepad2 className={`w-4 h-4 ${gamepadName ? "text-emerald-400" : "text-slate-500"}`} />
                      <span className="font-semibold tracking-wide">Xbox Controller</span>
                      <button
                        onClick={() => setGamepadEnabled((v) => !v)}
                        className={`px-2.5 py-0.5 rounded text-[11px] font-mono border ${
                          gamepadEnabled
                            ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                            : "bg-slate-800 border-slate-600 text-slate-400"
                        }`}
                      >
                        {gamepadEnabled ? "ON" : "OFF"}
                      </button>
                      <span className="text-[11px] font-mono text-slate-400 truncate max-w-[240px]">
                        {gamepadName ? gamepadName : "Press any Xbox button to activate"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
                      <span><strong className="text-cyan-300">L-Stick</strong> Up/Down & Yaw</span>
                      <span>·</span>
                      <span><strong className="text-cyan-300">R-Stick</strong> Move</span>
                      <span>·</span>
                      <span><strong className="text-emerald-300">A</strong> Takeoff</span>
                      <span>·</span>
                      <span><strong className="text-amber-300">B</strong> Land</span>
                      <span>·</span>
                      <span><strong className="text-slate-200">X</strong> Hover</span>
                      <span>·</span>
                      <span><strong className="text-cyan-300">Y</strong> Cam</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Attitude + Joysticks + Essential Telemetry */}
              <div className="xl:col-span-4 flex flex-col gap-3">
                <ArtificialHorizon
                  pitch={t?.pitch ?? null}
                  roll={t?.roll ?? null}
                  yaw={t?.yaw ?? null}
                />

                <div className="gcs-panel p-3">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-3 flex items-center justify-between">
                    <span>Virtual Joysticks</span>
                    <span className="text-cyan-400">
                      RC {rc.a}/{rc.b}/{rc.c}/{rc.d}
                    </span>
                  </div>
                  <div className="flex items-center justify-around gap-2">
                    <VirtualJoystick
                      label="THR / YAW"
                      onChange={(x, y) => {
                        setRc((prev) => ({ ...prev, d: x, c: y }));
                        if (connected) transmitRC(rc.a, rc.b, y, x);
                      }}
                    />
                    <VirtualJoystick
                      label="ROLL / PIT"
                      onChange={(x, y) => {
                        setRc((prev) => ({ ...prev, a: x, b: y }));
                        if (connected) transmitRC(x, y, rc.c, rc.d);
                      }}
                    />
                  </div>
                </div>

                {/* Essential Telemetry Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-2">
                  {[
                    { label: "BATTERY", val: formatNum(t?.battery, "%"), cls: batColor },
                    { label: "HEIGHT", val: formatNum(t?.height_cm, " cm"), cls: "text-cyan-300" },
                    { label: "TOF DIST", val: formatNum(t?.tof_cm, " cm"), cls: "text-slate-100" },
                    { label: "WI-FI SNR", val: formatNum(t?.wifi_snr, " dB"), cls: "text-emerald-300" },
                    { label: "TEMP", val: t?.temp_high_c != null ? `${t.temp_low_c}–${t.temp_high_c}°C` : "N/A", cls: "text-slate-100" },
                    { label: "FLIGHT TIME", val: formatDuration(status?.flight_duration_s ?? 0), cls: "text-slate-100" },
                  ].map((item) => (
                    <div key={item.label} className="gcs-panel px-2.5 py-2 font-mono">
                      <div className="text-[9px] text-slate-500 tracking-wider">{item.label}</div>
                      <div className={`text-sm font-semibold mt-0.5 ${item.cls}`}>{item.val}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "logs" && (
            <div className="gcs-panel p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    value={logQuery}
                    onChange={(e) => setLogQuery(e.target.value)}
                    placeholder="Search logs..."
                    className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono w-56"
                  />
                  <select
                    value={logFilter}
                    onChange={(e) => setLogFilter(e.target.value as typeof logFilter)}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono"
                  >
                    <option value="all">All Levels</option>
                    <option value="info">Info</option>
                    <option value="warning">Warning</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <button
                  onClick={async () => {
                    await api.clearLogs();
                    setLogs([]);
                  }}
                  className="gcs-btn-neutral"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear
                </button>
              </div>
              <div className="max-h-[65vh] overflow-y-auto font-mono text-[11px] divide-y divide-slate-800/70">
                {logs
                  .filter((l) => logFilter === "all" || l.level === logFilter)
                  .filter((l) => !logQuery || l.message.toLowerCase().includes(logQuery.toLowerCase()))
                  .map((l) => (
                    <div key={l.id} className="py-2 flex items-start gap-3">
                      <span className="text-slate-500 shrink-0">
                        {new Date(l.timestamp * 1000).toLocaleTimeString()}
                      </span>
                      <span
                        className={`uppercase px-1.5 rounded text-[10px] shrink-0 ${
                          l.level === "critical"
                            ? "bg-red-500/20 text-red-300"
                            : l.level === "warning"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-cyan-500/15 text-cyan-300"
                        }`}
                      >
                        {l.level}
                      </span>
                      <span className="text-slate-400 shrink-0">[{l.category}]</span>
                      <span className="text-slate-200">{l.message}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {tab === "settings" && config && (
            <div className="gcs-panel p-5 max-w-2xl space-y-4">
              <h2 className="text-sm font-semibold">Drone & Control Configuration</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                <label className="space-y-1">
                  <span className="text-slate-400">Drone IP Address</span>
                  <input
                    value={config.drone_ip}
                    onChange={(e) => setConfig({ ...config, drone_ip: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Command Port (UDP)</span>
                  <input
                    type="number"
                    value={config.command_port}
                    onChange={(e) => setConfig({ ...config, command_port: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">RC Update Rate (Hz)</span>
                  <input
                    type="number"
                    min={5}
                    max={30}
                    value={config.rc_rate_hz}
                    onChange={(e) => setConfig({ ...config, rc_rate_hz: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Max RC Speed Guardrail</span>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={config.max_rc_speed}
                    onChange={(e) => setConfig({ ...config, max_rc_speed: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Max Height Guardrail (cm)</span>
                  <input
                    type="number"
                    min={50}
                    max={1000}
                    value={config.max_height_cm}
                    onChange={(e) => setConfig({ ...config, max_height_cm: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Battery Warning (%)</span>
                  <input
                    type="number"
                    value={config.battery_warn_pct}
                    onChange={(e) => setConfig({ ...config, battery_warn_pct: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Battery Critical (%)</span>
                  <input
                    type="number"
                    value={config.battery_critical_pct}
                    onChange={(e) => setConfig({ ...config, battery_critical_pct: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5"
                  />
                </label>
              </div>
              <button
                onClick={async () => {
                  await api.updateConfig(config);
                  showToast("Configuration saved");
                }}
                className="gcs-btn-primary"
              >
                <CheckCircle2 className="w-4 h-4" /> Save Configuration
              </button>
            </div>
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-[#080d18]/95 border-t border-[#192640] flex items-center justify-around py-1.5 px-1 z-30">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded text-[10px] ${
              tab === item.id ? "text-cyan-300" : "text-slate-400"
            }`}
          >
            {item.icon}
            <span>{item.label.split(" ")[0]}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
