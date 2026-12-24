import { DemoStage } from "@/components/homepage/demos";
import { Booth, SplitSection } from "@/components/homepage/kit";

export function Releases() {
  return (
    <SplitSection words="left" id="releases" title="Your releases by month.">
      <Booth cube="Releases" className="max-[613px]:aspect-[358/324] xl:aspect-[358/324]">
        <DemoStage demo="releases" />
      </Booth>
    </SplitSection>
  );
}
