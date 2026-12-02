import { Suspense } from "react";
import { SignalementsView } from "@/components/signalements/SignalementsView";

export default function SignalementsPage() {
  return (
    <Suspense>
      <SignalementsView />
    </Suspense>
  );
}
