"use client";

import { useParams } from "next/navigation";
import { VoyageDetail } from "@/components/voyages/VoyageDetail";

export default function VoyagePage() {
  const { id } = useParams<{ id: string }>();
  return <VoyageDetail id={id} />;
}
