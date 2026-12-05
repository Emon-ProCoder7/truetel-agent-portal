export type AgentStatus = "working" | "waiting" | "blocked" | "idle";
export type EventKind = "step" | "waiting" | "done" | "blocked" | "request";
export type RequestStatus = "new" | "approved" | "in_progress" | "done" | "declined";
export type Urgency = "today" | "this_week" | "whenever";

export interface SystemDef {
  id: string;
  name: string;
}

export interface AgentDef {
  slug: string;
  name: string;
  short: string;
  role: string;
  systems: string[];
  can: string[];
  asks: string[];
  never: string[];
}

export interface AgentLive {
  slug: string;
  status: AgentStatus;
  summary: string;
  client: string | null;
  updated_at: string;
}

export interface AgentEvent {
  id: number | string;
  agent: string;
  kind: EventKind;
  summary: string;
  client: string | null;
  system: string | null;
  request_id: string | null;
  at: string;
}

export interface WorkRequest {
  id: string;
  title: string;
  details: string | null;
  client: string | null;
  urgency: Urgency;
  status: RequestStatus;
  requested_by: string;
  requested_name: string | null;
  agent: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface Me {
  email: string;
  name: string;
  role: "admin" | "member";
}

export interface SiteCount {
  name: string;
  total: number;
  online: number;
}

export interface FlowStatus {
  name: string;
  client: string;
  status: "ok" | "failed";
  last: string;
}

export interface SystemLive {
  id: string;
  connected: boolean;
  metrics: {
    devices?: number;
    online?: number;
    offline?: number;
    alerts?: number;
    sites?: SiteCount[];
    open_tickets?: number;
    total_tickets?: number;
    new_today?: number;
    active?: number;
    total_flows?: number;
    runs_hour?: number;
    failed_day?: number;
    workflows?: FlowStatus[];
  };
  synced_at: string;
}

export interface BridgeState {
  last_seen: string | null;
  label: string | null;
}
