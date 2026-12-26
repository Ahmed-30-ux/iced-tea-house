"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type SectionEntry = [string, { key: string; label: string; value: string }[]];

export function SubmissionDetailClient({
  sections,
  filename,
}: {
  sections: SectionEntry[];
  filename: string;
}) {
  const router = useRouter();

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(Object.fromEntries(sections.flatMap(([, items]) => items.map((i) => [i.key, i.value]))), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.push("/submissions")}>
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back
        </Button>
        <Button variant="outline" size="sm" onClick={exportJson}>
          <Download className="mr-1 h-4 w-4" />
          Export JSON
        </Button>
      </div>

      <div className="space-y-6">
        {sections.map(([sectionName, items]) => (
          <Card key={sectionName} className="overflow-hidden">
            <div className="border-b border-[#f7ede3] bg-[#fbf5ee] px-5 py-3">
              <h2 className="text-sm font-semibold text-[#3d2b23]">{sectionName}</h2>
            </div>
            <div className="divide-y divide-[#fbf5ee]">
              {items.map((item) => (
                <div key={item.key} className="grid grid-cols-1 gap-1 px-5 py-3 sm:grid-cols-3">
                  <dt className="text-sm font-medium text-[#806a5f]">{item.label}</dt>
                  <dd className="text-sm text-[#31211a] sm:col-span-2">{item.value}</dd>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
