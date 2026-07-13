// Epics API calls. Thin typed wrappers over apiFetch (mirrors lib/auth.ts).
import { apiFetch } from "./api";

export interface Epic {
  id: string;
  teamId: string;
  title: string;
  description: string | null;
  ticketCount: number;
  createdAt: string;
  modifiedAt: string;
}

export async function listEpics(teamId: string): Promise<Epic[]> {
  const { epics } = await apiFetch<{ epics: Epic[] }>(
    `/epics?teamId=${encodeURIComponent(teamId)}`,
  );
  return epics;
}

export async function createEpic(input: {
  teamId: string;
  title: string;
  description?: string;
}): Promise<Epic> {
  const { epic } = await apiFetch<{ epic: Epic }>("/epics", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return epic;
}

export async function updateEpic(
  id: string,
  input: { title: string; description?: string },
): Promise<Epic> {
  const { epic } = await apiFetch<{ epic: Epic }>(`/epics/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return epic;
}

export async function deleteEpic(id: string): Promise<void> {
  await apiFetch(`/epics/${id}`, { method: "DELETE" });
}
