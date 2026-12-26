import { readdir, readFile } from "fs/promises";
import { join } from "path";
import { PageHeader } from "@/components/page-header";
import { requireAuth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SubmissionsClient } from "./submissions-client";

export const dynamic = "force-dynamic";

const SUBMISSIONS_DIR = join(process.cwd(), "questionnaire-submissions");

type Submission = {
  id: string;
  submitted: string;
  name: string;
  role: string;
  contact: string;
  data: Record<string, unknown>;
};

async function getSubmissions(): Promise<Submission[]> {
  try {
    const files = await readdir(SUBMISSIONS_DIR);
    const jsonFiles = files.filter((f) => f.endsWith(".json"));

    const submissions: Submission[] = [];
    for (const file of jsonFiles) {
      const content = await readFile(join(SUBMISSIONS_DIR, file), "utf-8");
      const data = JSON.parse(content);
      submissions.push({
        id: file,
        submitted: data._submitted || "Unknown",
        name: data.q1_name || "—",
        role: data.q1_role || "—",
        contact: data.q1_contact || "—",
        data,
      });
    }

    return submissions.sort(
      (a, b) => new Date(b.submitted).getTime() - new Date(a.submitted).getTime()
    );
  } catch {
    return [];
  }
}

export default async function SubmissionsPage() {
  const session = await requireAuth();
  if (session.role === "STAFF") redirect("/orders/new");
  const submissions = await getSubmissions();

  return (
    <div>
      <PageHeader
        title="Questionnaire Submissions"
        description={`${submissions.length} submission${submissions.length !== 1 ? "s" : ""} received`}
      />
      <SubmissionsClient initialSubmissions={submissions} />
    </div>
  );
}
