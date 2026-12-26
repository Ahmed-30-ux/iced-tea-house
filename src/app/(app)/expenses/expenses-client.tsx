"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2, Download } from "lucide-react";
import { formatCurrency, formatDateTime, cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { DonutChart } from "@/components/charts/charts";
import { createExpenseAction } from "@/actions/expenses";

const EXPENSE_CATEGORIES = ["Rent", "Utilities", "Salaries", "Marketing", "Transport", "Packaging", "Maintenance", "Supplies", "Other"];

type Row = {
  id: string;
  expenseNumber: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  date: string;
  notes: string | null;
  user: string;
};

export function ExpensesClient({
  initialExpenses,
  byCategory,
}: {
  initialExpenses: Row[];
  byCategory: { category: string; amount: number }[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const filtered = initialExpenses.filter((e) => {
    const q = query.toLowerCase();
    const matchesQ = !q || e.description.toLowerCase().includes(q) || e.category.toLowerCase().includes(q) || e.expenseNumber.toLowerCase().includes(q);
    const matchesC = catFilter === "ALL" || e.category === catFilter;
    return matchesQ && matchesC;
  });

  const total = filtered.reduce((s, e) => s + e.amount, 0);

  const exportCsv = () => {
    const rows = ["id,date,category,description,amount,payment_method,created_by"];
    for (const e of initialExpenses) {
      rows.push(`${e.expenseNumber},${e.date},${e.category},"${e.description.replaceAll('"', '""')}",${e.amount},${e.paymentMethod},${e.user}`);
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "expenses.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Expenses exported");
  };

  return (
    <div>
      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="p-5">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 gap-2">
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search expenses..." className="max-w-xs flex-1" />
                <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-36">
                  <option value="ALL">All categories</option>
                  {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-[#806a5f]">Filtered: <b className="text-[#3d2b23]">{formatCurrency(total)}</b></span>
                <Button variant="outline" size="sm" onClick={exportCsv}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button size="sm" onClick={() => setOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> Add Expense
                </Button>
              </div>
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead className="text-right">Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-12 text-center text-[#a3897b]">No expenses found</TableCell></TableRow>
                )}
                {filtered.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>
                      <p className="font-medium text-[#3d2b23]">{e.description}</p>
                      <p className="text-[11px] text-[#a3897b]">{e.expenseNumber}</p>
                    </TableCell>
                    <TableCell>
                      <CategoryBadge category={e.category} />
                    </TableCell>
                    <TableCell className="text-xs text-[#806a5f]">{e.paymentMethod.split("_").join(" ").toLowerCase()}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums text-[#992f27]">-{formatCurrency(e.amount)}</TableCell>
                    <TableCell className="text-xs text-[#806a5f]">{e.user}</TableCell>
                    <TableCell className="text-right text-xs text-[#806a5f]">{formatDateTime(e.date)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>

        <Card>
          <div className="p-5">
            <h3 className="text-sm font-semibold text-[#3d2b23]">Last 30 days by category</h3>
            {byCategory.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#a3897b]">No expenses</p>
            ) : (
              <DonutChart data={byCategory.map((c) => ({ name: c.category, value: c.amount }))} currency="PKR" showValue={true} />
            )}
          </div>
        </Card>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Expense</DialogTitle>
            <DialogDescription>This immediately affects your cash and net profit.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4 px-5 py-4"
            action={async (formData) => {
              setBusy(true);
              const res = await createExpenseAction(null, formData);
              setBusy(false);
              if (res.ok) {
                toast.success("Expense recorded");
                setOpen(false);
                router.refresh();
              } else toast.error(res.error);
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="exp-cat">Category</Label>
                <Select id="exp-cat" name="category" required defaultValue="Packaging">
                  {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <Label htmlFor="exp-method">Payment method</Label>
                <Select id="exp-method" name="paymentMethod" defaultValue="CASH">
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                  <option value="OTHER">Other</option>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="exp-desc">Description</Label>
              <Input id="exp-desc" name="description" required placeholder="e.g. Ice purchase for the week" />
            </div>
            <div>
              <Label htmlFor="exp-amount">Amount</Label>
              <Input id="exp-amount" name="amount" type="number" min="0.01" step="0.01" required placeholder="0.00" />
            </div>
            <div>
              <Label htmlFor="exp-notes">Notes</Label>
              <Input id="exp-notes" name="notes" placeholder="Optional" />
            </div>
            <DialogFooter className="px-0">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Save expense
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function CategoryBadge({ category }: { category: string }) {
  const colors: Record<string, string> = {
    Rent: "bg-[#eef5f0] text-[#205d3a]",
    Utilities: "bg-[#fbe7d8] text-[#a83f21]",
    Salaries: "bg-[#f3e6dd] text-[#7a2f1e]",
    Marketing: "bg-pink-50 text-pink-700",
    Transport: "bg-[#fbe7d8] text-[#772b18]",
    Packaging: "bg-[#fbe7d8] text-[#772b18]",
    Maintenance: "bg-orange-50 text-orange-700",
    Supplies: "bg-[#f7ede3] text-[#70584c]",
    Other: "bg-[#f7ede3] text-[#806a5f]",
  };
  return (
    <span className={cn("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium", colors[category] ?? "bg-[#f7ede3] text-[#806a5f]")}>
      {category}
    </span>
  );
}