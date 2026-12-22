import type {
  CardConfigResponse,
  GpuInfo,
  PlayerProfile,
  RankOption,
  ServerStatus,
  WsIncomingMessage
} from "../contracts/protocol";

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, { cache: "no-store", ...init });
  if (!resp.ok) {
    throw new Error(`${url} failed (${resp.status})`);
  }
  return (await resp.json()) as T;
}

export function fetchStatus(): Promise<ServerStatus> {
  return fetchJson<ServerStatus>("/status");
}

export function fetchGpu(): Promise<GpuInfo> {
  return fetchJson<GpuInfo>("/gpu");
}

export function fetchRanks(): Promise<{ ranks: RankOption[] }> {
  return fetchJson<{ ranks: RankOption[] }>("/ranks");
}

export function fetchCardConfig(): Promise<CardConfigResponse> {
  return fetchJson<CardConfigResponse>("/api/card-config");
}

export function fetchProfile(): Promise<PlayerProfile> {
  return fetchJson<PlayerProfile>("/api/profile");
}

export function resetProfile(): Promise<PlayerProfile> {
  return fetchJson<PlayerProfile>("/api/profile/reset", { method: "POST" });
}

export function postControlAction(
  path: "/stop_katago" | "/restart_katago" | "/desktop_exit",
  exitToken?: string
): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {};
  if (exitToken) {
    headers["x-rogue-go-ui-exit-token"] = exitToken;
  }
  return fetchJson<Record<string, unknown>>(path, { method: "POST", headers });
}

export function postIdleTimeout(seconds: number, exitToken?: string): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (exitToken) {
    headers["x-rogue-go-ui-exit-token"] = exitToken;
  }
  return fetchJson<Record<string, unknown>>("/engine_idle_timeout", {
    method: "POST",
    headers,
    body: JSON.stringify({ seconds })
  });
}

export type SocketStatus = "connecting" | "open" | "closed";

export class GameSocket {
  private readonly url: string;
  private readonly onMessage: (msg: WsIncomingMessage) => void;
  private readonly onStatus: (status: SocketStatus) => void;
  private ws: WebSocket | null = null;
  private closedManually = false;
  private reconnectTimer: number | null = null;
  private retryDelay = 400;
  private queue: string[] = [];

  constructor(
    gameId: string,
    onMessage: (msg: WsIncomingMessage) => void,
    onStatus: (status: SocketStatus) => void
  ) {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    this.url = `${proto}//${window.location.host}/ws/${encodeURIComponent(gameId)}`;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.connect(false);
  }

  private connect(isReconnect: boolean): void {
    if (this.closedManually) return;
    this.onStatus("connecting");
    const ws = new WebSocket(this.url);
    this.ws = ws;

    ws.onopen = () => {
      this.retryDelay = 400;
      this.onStatus("open");
      if (isReconnect && this.queue.length === 0) {
        ws.send(JSON.stringify({ action: "reconnect" }));
      }
      while (this.queue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const next = this.queue.shift();
        if (next) ws.send(next);
      }
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as WsIncomingMessage;
        this.onMessage(parsed);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      this.ws = null;
      this.onStatus("closed");
      if (!this.closedManually) {
        const wait = this.retryDelay;
        this.retryDelay = Math.min(4000, Math.round(this.retryDelay * 1.6));
        this.reconnectTimer = window.setTimeout(() => this.connect(true), wait);
      }
    };
  }

  send(payload: Record<string, unknown>): void {
    const raw = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
    } else {
      this.queue.push(raw);
    }
  }

  close(): void {
    this.closedManually = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
