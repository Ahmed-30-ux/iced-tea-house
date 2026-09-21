"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Trash2, Search, FileText } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Submission = {
  id: string;
  submitted: string;
  name: string;
  role: string;
  contact: string;
  data: Record<string, unknown>;
};

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function SubmissionsClient({ initialSubmissions }: { initialSubmissions: Submission[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");

  const filtered = initialSubmissions.filter((s) => {
    const q = query.toLowerCase();
    return (
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.role.toLowerCase().includes(q) ||
      s.contact.toLowerCase().includes(q) ||
      s.id.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search by name, role, contact..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      <Card>
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400">
            <FileText className="mb-3 h-10 w-10" />
            <p className="text-sm font-medium">No submissions yet</p>
            <p className="text-xs">Submissions will appear here when the questionnaire is filled out.</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead className="w-20">Answers</TableHead>
                <TableHead className="w-16">View</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((s) => {
                const answerCount = Object.keys(s.data).filter(
                  (k) => !k.startsWith("_") && s.data[k] !== "" && s.data[k] !== null
                ).length;
                return (
                  <TableRow key={s.id} className="cursor-pointer hover:bg-stone-50" onClick={() => router.push(`/submissions/${encodeURIComponent(s.id)}`)}>
                    <TableCell className="text-sm text-slate-500">{formatDate(s.submitted)}</TableCell>
                    <TableCell className="font-medium text-slate-900">{s.name}</TableCell>
                    <TableCell className="text-sm text-slate-600">{s.role}</TableCell>
                    <TableCell className="text-sm text-slate-500">{s.contact}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                        {answerCount} answers
                      </span>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push(`/submissions/${encodeURIComponent(s.id)}`);
                        }}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
