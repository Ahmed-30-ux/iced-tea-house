import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import { existsSync } from "fs";
import path from "path";

const SUBMISSIONS_DIR = path.join(process.cwd(), "questionnaire-submissions");

export async function POST(req: NextRequest) {
  try {
    const data = await req.json();

    if (!data || Object.keys(data).length === 0) {
      return NextResponse.json({ ok: false, error: "No data received" }, { status: 400 });
    }

    if (!existsSync(SUBMISSIONS_DIR)) {
      await mkdir(SUBMISSIONS_DIR, { recursive: true });
    }

    const timestamp = data._submitted || new Date().toISOString();
    const filename = `submission_${Date.now()}.json`;

    await writeFile(
      path.join(SUBMISSIONS_DIR, filename),
      JSON.stringify(data, null, 2),
      "utf-8"
    );

    return NextResponse.json({ ok: true, message: "Submission saved", id: filename });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, message: "Questionnaire API is running" });
}
