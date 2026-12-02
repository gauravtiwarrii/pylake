import { LearningFrame } from "@/components/academy/frame";
import { Verification } from "@/components/academy/verification";

export default async function VerifyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <LearningFrame>
      <Verification id={id} />
    </LearningFrame>
  );
}
