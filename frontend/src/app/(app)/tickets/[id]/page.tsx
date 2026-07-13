"use client";

import { useParams } from "next/navigation";
import { TicketEditor } from "@/components/TicketEditor";

// Ticket details / edit screen (Wireframe 3), routed under the board.
export default function TicketDetailsPage() {
  const params = useParams<{ id: string }>();
  return <TicketEditor mode="edit" ticketId={params.id} />;
}
