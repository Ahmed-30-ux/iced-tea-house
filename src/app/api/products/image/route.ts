import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import { NextResponse } from "next/server";
import { getSession, roleAtLeast } from "@/lib/auth";

export const runtime = "nodejs";

const imageTypes: Record<string, { extension: string; signature: (bytes: Uint8Array) => boolean }> = {
  "image/png": {
    extension: "png",
    signature: (b) => b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  "image/jpeg": {
    extension: "jpg",
    signature: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  "image/webp": {
    extension: "webp",
    signature: (b) => b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  },
};

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Please sign in to upload an image" }, { status: 401 });
    if (!session.businessId || !roleAtLeast(session.role, "MANAGER")) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose a product image first" }, { status: 400 });
    }
    if (file.size < 1 || file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: "Image must be smaller than 5 MB" }, { status: 400 });
    }

    const type = imageTypes[file.type];
    if (!type) {
      return NextResponse.json({ error: "Use a PNG, JPG, or WebP image" }, { status: 400 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!type.signature(bytes)) {
      return NextResponse.json({ error: "That file doesn’t appear to be a valid image" }, { status: 400 });
    }

    const directory = join(process.cwd(), "public", "uploads", "products");
    await mkdir(directory, { recursive: true });
    const filename = `${randomUUID()}.${type.extension}`;
    await writeFile(join(directory, filename), bytes, { flag: "wx" });
    return NextResponse.json({ url: `/uploads/products/${filename}` });
  } catch (error) {
    console.error("Product image upload failed:", error);
    return NextResponse.json({ error: "Could not upload the product image" }, { status: 500 });
  }
}
