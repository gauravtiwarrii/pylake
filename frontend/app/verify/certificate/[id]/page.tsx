import { Verification } from "@/components/academy/verification";

export default async function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  return <Verification id={(await params).id} />;
}
