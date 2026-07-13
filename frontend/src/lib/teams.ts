// Teams API calls. Thin typed wrappers over apiFetch (mirrors lib/auth.ts).
import { apiFetch } from "./api";

export interface Team {
  id: string;
  name: string;
  ticketCount: number;
  epicCount: number;
  createdAt: string;
  modifiedAt: string;
}

export async function listTeams(): Promise<Team[]> {
  const { teams } = await apiFetch<{ teams: Team[] }>("/teams");
  return teams;
}

export async function createTeam(name: string): Promise<Team> {
  const { team } = await apiFetch<{ team: Team }>("/teams", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  return team;
}

export async function renameTeam(id: string, name: string): Promise<Team> {
  const { team } = await apiFetch<{ team: Team }>(`/teams/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
  return team;
}

export async function deleteTeam(id: string): Promise<void> {
  await apiFetch(`/teams/${id}`, { method: "DELETE" });
}
