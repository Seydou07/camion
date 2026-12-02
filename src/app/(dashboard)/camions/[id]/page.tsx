"use client";

import { useParams } from "next/navigation";
import { CamionFiche } from "@/components/camions/fiche/CamionFiche";

export default function CamionDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <CamionFiche key={id} id={id} />;
}
