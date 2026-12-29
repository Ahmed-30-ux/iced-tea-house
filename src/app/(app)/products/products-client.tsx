"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2, Upload, X } from "lucide-react";
import { formatCurrency, cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SearchInput, EmptyState } from "@/components/ui/shared";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { createProductAction, updateProductAction } from "@/actions/products";

type Row = {
  id: string;
  name: string;
  sku: string | null;
  category: string;
  sellingPrice: number;
  largePrice: number | null;
  costPrice: number;
  imageUrl?: string | null;
  status: string;
  productCount: number;
};

type Category = { id: string; name: string };

export function ProductsClient({ initialProducts, categories }: { initialProducts: Row[]; categories: Category[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);

  const filtered = initialProducts.filter((p) => {
    const q = query.toLowerCase();
    const matchesQ = !q || p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    const matchesS = statusFilter === "ALL" || p.status === statusFilter;
    return matchesQ && matchesS;
  });

  const openCreate = () => {
    setEditing(null);
    setImageUrl("");
    setDialogOpen(true);
  };
  const openEdit = (p: Row) => {
    setEditing(p);
    setImageUrl(p.imageUrl ?? "");
    setDialogOpen(true);
  };

  const uploadImage = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be smaller than 5 MB");
      return;
    }
    setUploadingImage(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/products/image", { method: "POST", body });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? "Could not upload image");
      setImageUrl(result.url);
      toast.success("Product image uploaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not upload image");
    } finally {
      setUploadingImage(false);
    }
  };

  const ProductForm = (
    <form
      action={async (formData: FormData) => {
        setSubmitting(true);
        if (editing) formData.append("id", editing.id);
        const res = editing ? await updateProductAction(null, formData) : await createProductAction(null, formData);
        setSubmitting(false);
        if (res.ok) {
          toast.success(editing ? "Product updated" : "Product created");
          setDialogOpen(false);
          router.refresh();
        } else {
          toast.error(res.error);
        }
      }}
      className="space-y-4 px-5 py-4"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="name">Product name</Label>
          <Input id="name" name="name" required defaultValue={editing?.name} placeholder="Peach Iced Tea" />
        </div>
        <div>
          <Label htmlFor="sku">SKU</Label>
          <Input id="sku" name="sku" defaultValue={editing?.sku ?? ""} placeholder="PIT-500" />
        </div>
        <div>
          <Label htmlFor="categoryId">Category</Label>
          <Select id="categoryId" name="categoryId" defaultValue={editing?.category ?? ""}>
            <option value="">Uncategorized</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="sellingPrice">Regular price</Label>
          <Input id="sellingPrice" name="sellingPrice" type="number" step="0.01" min="0" required defaultValue={editing?.sellingPrice ?? ""} />
        </div>
        <div>
          <Label htmlFor="largePrice">Large price (optional)</Label>
          <Input id="largePrice" name="largePrice" type="number" step="0.01" min="0" defaultValue={editing?.largePrice ?? ""} placeholder="e.g. 420" />
        </div>
        <div>
          <Label htmlFor="costPrice">Cost price</Label>
          <Input id="costPrice" name="costPrice" type="number" step="0.01" min="0" required defaultValue={editing?.costPrice ?? ""} />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="productImage">Product picture (optional)</Label>
          <input type="hidden" name="imageUrl" value={imageUrl} />
          <div className="mt-1 flex flex-wrap items-center gap-3 rounded-lg border border-[#e6cfc0] bg-[#fffbf7] p-3">
            {imageUrl ? (
              <img src={imageUrl} alt="Product preview" className="h-16 w-16 rounded-md border border-[#e6cfc0] object-cover" />
            ) : (
              <div className="grid h-16 w-16 place-items-center rounded-md bg-[#fbe7d8] text-xs text-[#806a5f]">No image</div>
            )}
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <label htmlFor="productImage" className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#dcc3b2] bg-white px-3 text-sm font-medium text-[#5a4339] hover:bg-[#fbf5ee]">
                {uploadingImage ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {uploadingImage ? "Uploading..." : imageUrl ? "Change picture" : "Choose picture"}
              </label>
              {imageUrl && (
                <button type="button" onClick={() => setImageUrl("")} disabled={uploadingImage} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[#992f27] hover:bg-[#fde8e3]">
                  <X className="h-3.5 w-3.5" /> Remove
                </button>
              )}
              <span className="text-[11px] text-[#806a5f]">PNG, JPG, or WebP · up to 5 MB</span>
            </div>
            <input id="productImage" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { void uploadImage(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
          </div>
        </div>
        {editing && (
          <div>
            <Label htmlFor="status">Status</Label>
            <Select id="status" name="status" defaultValue={editing.status}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="DISCONTINUED">Discontinued</option>
            </Select>
          </div>
        )}
      </div>
      <DialogFooter className="px-0">
        <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
        <Button type="submit" disabled={submitting || uploadingImage}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {editing ? "Save changes" : "Create product"}
        </Button>
      </DialogFooter>
    </form>
  );

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 gap-2">
          <SearchInput value={query} onChange={setQuery} placeholder="Search products..." className="max-w-xs flex-1" />
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32">
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="DISCONTINUED">Discontinued</option>
          </Select>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> Add Product
        </Button>
      </div>

      <Card>
        {filtered.length === 0 ? (
          <EmptyState
            title="No products found"
            description={query ? "Try a different search." : "Add your first product to start selling."}
            action={<Button onClick={openCreate}><Plus className="h-4 w-4" /> Add Product</Button>}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead className="text-right">Margin</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => {
                const margin = p.sellingPrice > 0 ? Math.round(((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100) : 0;
                return (
                  <TableRow key={p.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        {p.imageUrl ? (
                          <img src={p.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-md border border-[#ead8cb] object-cover" />
                        ) : (
                          <div className="h-10 w-10 shrink-0 rounded-md bg-[#fbe7d8]" />
                        )}
                        <div>
                          <Link href={`/products/${p.id}`} className="font-medium text-[#3d2b23] hover:text-[#772b18] hover:underline">
                            {p.name}
                          </Link>
                          <p className="text-xs text-[#a3897b]">{p.sku ?? ""}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-[#70584c]">{p.category}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(p.sellingPrice)}</TableCell>
                    <TableCell className="text-right text-[#70584c] tabular-nums">{formatCurrency(p.costPrice)}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant={margin >= 50 ? "success" : margin >= 30 ? "secondary" : "warning"}>
                        {margin}%
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Badge variant={p.status === "ACTIVE" ? "success" : "neutral"}>{p.status.toLowerCase()}</Badge>
                        <button onClick={() => openEdit(p)} className="text-xs text-[#a3897b] hover:text-[#a83f21]">Edit</button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.name}` : "Add Product"}</DialogTitle>
            <DialogDescription>
              {editing ? "Adjust product details." : "Create a product for the menu."}
            </DialogDescription>
          </DialogHeader>
          {ProductForm}
        </DialogContent>
      </Dialog>
    </div>
  );
}
