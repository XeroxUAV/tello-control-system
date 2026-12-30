import type {
  AppConfig,
  DroneModel,
  LogEntry,
  SystemStatus,
} from "../types/gcs";

const jsonHeaders = { "Content-Type": "application/json" };

export const api = {
  async getStatus(): Promise<SystemStatus> {
    const r = await fetch("/api/status");
    if (!r.ok) throw new Error("Failed to fetch status");
    return r.json();
  },

  async connect(model: DroneModel, droneIp?: string) {
    const r = await fetch("/api/connect", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ model, drone_ip: droneIp || undefined }),
    });
    return r.json();
  },

  async disconnect() {
    const r = await fetch("/api/disconnect", { method: "POST" });
    return r.json();
  },

  async sendCommand(payload: Record<string, unknown>) {
    const r = await fetch("/api/command", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify(payload),
    });
    return r.json();
  },

  async sendRC(a: number, b: number, c: number, d: number, ownerId?: string) {
    const r = await fetch("/api/rc", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ a, b, c, d, owner_id: ownerId }),
    });
    return r.json();
  },

  async takeSnapshot() {
    const r = await fetch("/api/video/snapshot", { method: "POST" });
    return r.json();
  },

  async startRecording() {
    const r = await fetch("/api/video/record/start", { method: "POST" });
    return r.json();
  },

  async stopRecording() {
    const r = await fetch("/api/video/record/stop", { method: "POST" });
    return r.json();
  },

  async listRecordings(): Promise<{ items: Array<{ filename: string; kind: string; size_bytes: number; created_at: number }> }> {
    const r = await fetch("/api/recordings");
    return r.json();
  },

  async getLogs(): Promise<{ logs: LogEntry[] }> {
    const r = await fetch("/api/logs");
    return r.json();
  },

  async clearLogs() {
    await fetch("/api/logs", { method: "DELETE" });
  },

  async getConfig(): Promise<AppConfig> {
    const r = await fetch("/api/config");
    return r.json();
  },

  async updateConfig(cfg: AppConfig) {
    const r = await fetch("/api/config", {
      method: "PUT",
      headers: jsonHeaders,
      body: JSON.stringify(cfg),
    });
    return r.json();
  },
};
