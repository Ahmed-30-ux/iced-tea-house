"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Building2,
  Users,
  FolderTree,
  ScrollText,
  Shield,
  Loader2,
  Plus,
  Trash2,
  KeyRound,
  MapPin,
  Archive,
} from "lucide-react";
import { cn, formatDateTime, initials } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { updateBusinessInfoAction, updateProfileAction, changePasswordAction, updateCardFeeAction, getCardFeeAction, updateArchivedSectionsAction, saveBusinessPreferencesAction, deleteTeamMemberAction, type BusinessPreferences } from "@/actions/settings";
import type { ArchivedSections } from "@/lib/archive-settings";
import { registerUserAction } from "@/actions/auth";
import { createCategoryAction, deleteCategoryAction } from "@/actions/categories";
import { createLocationAction, deleteLocationAction } from "@/actions/locations";

type BusinessData = { name: string; tagline: string; instagram: string; currency: string; isDemo: boolean; archivedSections: ArchivedSections };
type UserData = { id: string; name: string; email: string; role: string; active: boolean; createdAt: string };
type CategoryData = { id: string; name: string; description: string | null; productCount: number };
type LocationData = { id: string; name: string; address: string | null; phone: string | null; isActive: boolean };

const roleLabel: Record<string, string> = { OWNER: "Owner", MANAGER: "Manager", STAFF: "Staff" };
const roleColor: Record<string, string> = { OWNER: "bg-[#f0c2aa] text-[#7a2f1e]", MANAGER: "bg-[#e5f3df] text-[#205d3a]", STAFF: "bg-[#f7ede3] text-[#70584c]" };

export function SettingsClient({
  business,
  users,
  categories,
  locations,
  canManageArchivedSections,
  canManagePreferences,
  preferences,
}: {
  business: BusinessData;
  users: UserData[];
  categories: CategoryData[];
  locations: LocationData[];
  canManageArchivedSections: boolean;
  canManagePreferences: boolean;
  preferences: BusinessPreferences;
}) {
  const router = useRouter();
  const [tab, setTab] = useState("business");
  const [busy, setBusy] = useState(false);
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [addCatOpen, setAddCatOpen] = useState(false);
  const [addLocOpen, setAddLocOpen] = useState(false);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
      <div className="lg:col-span-1">
        <div className="space-y-1 rounded-xl border border-[#e6cfc0] bg-white p-2">
          <SettingTab active={tab === "team"} onClick={() => setTab("team")} icon={<Users className="h-4 w-4" />} label="Team & Roles" />
          <SettingTab active={tab === "categories"} onClick={() => setTab("categories")} icon={<FolderTree className="h-4 w-4" />} label="Product Categories" />
          <SettingTab active={tab === "locations"} onClick={() => setTab("locations")} icon={<MapPin className="h-4 w-4" />} label="Locations" />
          <SettingTab active={tab === "preferences"} onClick={() => setTab("preferences")} icon={<Shield className="h-4 w-4" />} label="Payment & Expenses" />
          {canManageArchivedSections && <SettingTab active={tab === "archived"} onClick={() => setTab("archived")} icon={<Archive className="h-4 w-4" />} label="Archived Sections" />}
          <SettingTab active={tab === "account"} onClick={() => setTab("account")} icon={<KeyRound className="h-4 w-4" />} label="My Account" />
        </div>
      </div>

      <div className="lg:col-span-3">
        {tab === "team" && (
          <TeamSettings users={users} setBusy={setBusy} busy={busy} onAdd={() => setAddUserOpen(true)} />
        )}
        {tab === "categories" && (
          <CategoriesSettings categories={categories} onAdd={() => setAddCatOpen(true)} />
        )}
        {tab === "locations" && (
          <LocationsSettings locations={locations} onAdd={() => setAddLocOpen(true)} />
        )}
        {tab === "preferences" && <PreferencesSettings initial={preferences} canEdit={canManagePreferences} />}
        {tab === "archived" && canManageArchivedSections && <ArchivedSectionsSettings initial={business.archivedSections} />}
        {tab === "account" && <AccountSettings />}
      </div>

      <Dialog open={addUserOpen} onOpenChange={setAddUserOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Team Member</DialogTitle>
            <DialogDescription>Default password: password123</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4 px-5 py-4"
            action={async (formData) => {
              const res = await registerUserAction(null, formData);
              if (res.ok) {
                toast.success("Team member added");
                setAddUserOpen(false);
                router.refresh();
              } else toast.error(res.error);
            }}
          >
            <div>
              <Label htmlFor="user-name">Full name</Label>
              <Input id="user-name" name="name" required placeholder="Team member name" />
            </div>
            <div>
              <Label htmlFor="user-email">Email</Label>
              <Input id="user-email" name="email" type="email" required placeholder="name@business.com" />
            </div>
            <div>
              <Label htmlFor="user-role">Role</Label>
              <Select id="user-role" name="role" defaultValue="STAFF">
                <option value="STAFF">Staff — orders and products</option>
                <option value="OWNER">Owner — full access</option>
              </Select>
            </div>
            <DialogFooter className="px-0">
              <Button type="button" variant="outline" onClick={() => setAddUserOpen(false)}>Cancel</Button>
              <Button type="submit">Add member</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={addCatOpen} onOpenChange={setAddCatOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Category</DialogTitle>
            <DialogDescription>Group products by a new category.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4 px-5 py-4"
            action={async (formData) => {
              const res = await createCategoryAction(null, formData);
              if (res.ok) {
                toast.success("Category added");
                setAddCatOpen(false);
                router.refresh();
              } else toast.error(res.error);
            }}
          >
            <div>
              <Label htmlFor="cat-name">Name</Label>
              <Input id="cat-name" name="name" required placeholder="e.g. Smoothies" />
            </div>
            <div>
              <Label htmlFor="cat-desc">Description (optional)</Label>
              <Input id="cat-desc" name="description" placeholder="What goes here?" />
            </div>
            <DialogFooter className="px-0">
              <Button type="button" variant="outline" onClick={() => setAddCatOpen(false)}>Cancel</Button>
              <Button type="submit">Add category</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={addLocOpen} onOpenChange={setAddLocOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Location</DialogTitle>
            <DialogDescription>Add a new store or warehouse location.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4 px-5 py-4"
            action={async (formData) => {
              const res = await createLocationAction(null, formData);
              if (res.ok) {
                toast.success("Location added");
                setAddLocOpen(false);
                router.refresh();
              } else toast.error(res.error);
            }}
          >
            <div>
              <Label htmlFor="loc-name">Location name</Label>
              <Input id="loc-name" name="name" required placeholder="e.g. Main Store" />
            </div>
            <div>
              <Label htmlFor="loc-address">Address (optional)</Label>
              <Input id="loc-address" name="address" placeholder="123 Main St" />
            </div>
            <div>
              <Label htmlFor="loc-phone">Phone (optional)</Label>
              <Input id="loc-phone" name="phone" placeholder="+92 300 1234567" />
            </div>
            <DialogFooter className="px-0">
              <Button type="button" variant="outline" onClick={() => setAddLocOpen(false)}>Cancel</Button>
              <Button type="submit">Add location</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SettingTab({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
        active ? "bg-[#fbe7d8] text-[#772b18]" : "text-[#70584c] hover:bg-[#fbf5ee]"
      )}
    >
      <span className={active ? "text-[#a83f21]" : "text-[#a3897b]"}>{icon}</span>
      {label}
    </button>
  );
}

function BusinessSettings({ business, setBusy, busy }: { business: BusinessData; setBusy: (b: boolean) => void; busy: boolean }) {
  const router = useRouter();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Business Information</CardTitle>
        <CardDescription>Branding shown across your dashboard. Configurable for any business.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          action={async (formData) => {
            setBusy(true);
            const res = await updateBusinessInfoAction(null, formData);
            setBusy(false);
            if (res.ok) {
              toast.success("Business information updated");
              router.refresh();
            } else toast.error(res.error);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="b-name">Business name</Label>
              <Input id="b-name" name="name" required defaultValue={business.name} />
            </div>
            <div>
              <Label htmlFor="b-currency">Currency</Label>
              <Select id="b-currency" name="currency" defaultValue={business.currency}>
                <option value="PKR">PKR — Pakistani Rupee</option>
                <option value="USD">USD — US Dollar</option>
                <option value="GBP">GBP — British Pound</option>
                <option value="AED">AED — UAE Dirham</option>
                <option value="SAR">SAR — Saudi Riyal</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="b-tagline">Tagline</Label>
              <Input id="b-tagline" name="tagline" defaultValue={business.tagline ?? ""} />
            </div>
            <div>
              <Label htmlFor="b-instagram">Instagram</Label>
              <Input id="b-instagram" name="instagram" defaultValue={business.instagram ?? ""} placeholder="@yourhandle" />
            </div>
          </div>
          <div className="rounded-xl bg-[#fbf5ee] p-4">
            <p className="text-xs text-[#806a5f]">Current branding</p>
            <div className="mt-2 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl   text-lg">iced.</div>
              <div>
                <p className="text-sm font-bold text-[#3d2b23]">{business.name}</p>
                <p className="text-xs text-[#806a5f]">{business.instagram ? `Instagram: ${business.instagram}` : business.tagline || "Your business. One connected dashboard."}</p>
              </div>
            </div>
          </div>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Save changes
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function TeamSettings({ users, onAdd }: { users: UserData[]; onAdd: () => void; setBusy: (b: boolean) => void; busy: boolean }) {
  const router = useRouter();
  const [pendingDelete, setPendingDelete] = useState<UserData | null>(null);
  const [deleting, setDeleting] = useState(false);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    const result = await deleteTeamMemberAction(pendingDelete.id);
    setDeleting(false);
    if (!result.ok) toast.error(result.error ?? "Could not delete team member");
    else {
      toast.success("Team member deleted");
      setPendingDelete(null);
      router.refresh();
    }
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle>Team & Roles</CardTitle>
          <CardDescription>Role-based access: Owner, Manager, Staff.</CardDescription>
        </div>
        <Button size="sm" onClick={onAdd}>
          <Plus className="h-3.5 w-3.5" /> Add member
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full   text-[10px] font-bold text-white">
                      {initials(u.name)}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-[#3d2b23]">{u.name}</p>
                      <p className="text-xs text-[#a3897b]">{u.email}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium", roleColor[u.role] ?? roleColor.STAFF)}>
                    <Shield className="h-3 w-3" />
                    {roleLabel[u.role] ?? u.role}
                  </span>
                </TableCell>
                <TableCell>
                  <Badge variant={u.active ? "success" : "neutral"}>{u.active ? "Active" : "Inactive"}</Badge>
                </TableCell>
                <TableCell className="text-xs text-[#806a5f]">{formatDateTime(u.createdAt)}</TableCell>
                <TableCell className="text-right">
                  <button type="button" aria-label={`Delete ${u.name}`} onClick={() => setPendingDelete(u)} className="rounded-md p-1.5 text-[#dcc3b2] hover:bg-[#fde8e3] hover:text-[#992f27]">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
      <Dialog open={pendingDelete !== null} onOpenChange={(open) => !open && !deleting && setPendingDelete(null)}>
        {pendingDelete && (
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Delete team member?</DialogTitle>
              <DialogDescription>
                {pendingDelete.name} ({pendingDelete.email}) will be removed from this team. This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPendingDelete(null)} disabled={deleting}>Cancel</Button>
              <Button type="button" onClick={confirmDelete} disabled={deleting}>
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete member
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </Card>
  );
}

function CategoriesSettings({ categories, onAdd }: { categories: CategoryData[]; onAdd: () => void }) {
  const router = useRouter();
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle>Product Categories</CardTitle>
          <CardDescription>Customize how your products are grouped.</CardDescription>
        </div>
        <Button size="sm" onClick={onAdd}>
          <Plus className="h-3.5 w-3.5" /> Add category
        </Button>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {categories.length === 0 && <p className="py-6 text-center text-sm text-[#a3897b]">No categories yet</p>}
          {categories.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border border-[#f7ede3] p-3">
              <div>
                <p className="text-sm font-medium text-[#3d2b23]">{c.name}</p>
                <p className="text-xs text-[#a3897b]">{c.description ?? ""} · {c.productCount} products</p>
              </div>
              <button
                onClick={async () => {
                  const res = await deleteCategoryAction(c.id);
                  if (res.ok) {
                    toast.success("Category deleted");
                    router.refresh();
                  } else toast.error(res.error);
                }}
                className="rounded-md p-1.5 text-[#dcc3b2] hover:bg-[#fde8e3] hover:text-[#992f27]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function LocationsSettings({ locations, onAdd }: { locations: LocationData[]; onAdd: () => void }) {
  const router = useRouter();
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle>Locations</CardTitle>
          <CardDescription>Manage your store locations for multi-site operations.</CardDescription>
        </div>
        <Button size="sm" onClick={onAdd}>
          <Plus className="h-3.5 w-3.5" /> Add location
        </Button>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {locations.length === 0 && <p className="py-6 text-center text-sm text-[#a3897b]">No locations yet</p>}
          {locations.map((loc) => (
            <div key={loc.id} className="flex items-center justify-between rounded-lg border border-[#f7ede3] p-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#fbe7d8]">
                  <MapPin className="h-4 w-4 text-[#a83f21]" />
                </div>
                <div>
                  <p className="text-sm font-medium text-[#3d2b23]">{loc.name}</p>
                  <p className="text-xs text-[#a3897b]">
                    {loc.address ?? "No address"} {loc.phone ? `· ${loc.phone}` : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={loc.isActive ? "success" : "neutral"}>{loc.isActive ? "Active" : "Inactive"}</Badge>
                {loc.isActive && (
                  <button
                    onClick={async () => {
                      const res = await deleteLocationAction(loc.id);
                      if (res.ok) {
                        toast.success("Location deactivated");
                        router.refresh();
                      } else toast.error(res.error);
                    }}
                    className="rounded-md p-1.5 text-[#dcc3b2] hover:bg-[#fde8e3] hover:text-[#992f27]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function PreferencesSettings({ initial, canEdit }: { initial: BusinessPreferences; canEdit: boolean }) {
  const [cardFee, setCardFee] = useState(2.5);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const router = useRouter();
  const [prefs, setPrefs] = useState(initial);
  const [categoryInput, setCategoryInput] = useState("");
  const [customInput, setCustomInput] = useState("");
  const [discountSlots, setDiscountSlots] = useState<string[]>(() =>
    [0, 1, 2, 3].map((i) => (initial.discountOptions[i] != null ? String(initial.discountOptions[i]) : ""))
  );

  useState(() => {
    getCardFeeAction().then((res) => {
      if (res.ok && res.cardFeePercent !== undefined) {
        setCardFee(res.cardFeePercent);
      }
      setLoaded(true);
    });
  });

  const saveCardFee = async () => {
    setSaving(true);
    const res = await updateCardFeeAction(cardFee);
    setSaving(false);
    if (res.ok) {
      toast.success(`Card fee set to ${cardFee}%`);
    } else {
      toast.error(res.error ?? "Failed to save");
    }
  };

  const savePreferences = async () => {
    setSaving(true);
    const discountOptions = [...new Set(discountSlots.map((v) => Number(v)).filter((v) => Number.isFinite(v) && v > 0 && v <= 20))].sort((a, b) => a - b);
    const res = await saveBusinessPreferencesAction({ ...prefs, discountOptions });
    setSaving(false);
    if (!res.ok) return toast.error(res.error ?? "Could not save preferences");
    toast.success("Settings saved");
    router.refresh();
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Card / POS Processing Fee</CardTitle>
          <CardDescription>Automatically added to orders paid by card. Currently set to {cardFee}%.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-3">
            <Label className="whitespace-nowrap">Fee percentage</Label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="10"
              value={cardFee}
              onChange={(e) => setCardFee(Number(e.target.value))}
              className="h-9 w-24 rounded-lg border border-[#e6cfc0] px-3 text-sm focus:border-[#a83f21] focus:outline-none"
            />
            <span className="text-sm text-[#806a5f]">%</span>
            <Button size="sm" onClick={saveCardFee} disabled={saving}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Save
            </Button>
          </div>
          <p className="mt-2 text-xs text-[#a3897b]">
            This fee is calculated on the subtotal and added to the total when payment method is Card.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Payment Methods</CardTitle>
          <CardDescription>Choose which tender options are available on new orders.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {([["CASH", "Cash"], ["BANK_TRANSFER", "Bank transfer"], ["CARD", "Card"], ["OTHER", "Other"]] as const).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-[#5a4339]"><input disabled={!canEdit} type="checkbox" checked={prefs.paymentMethods.includes(key)} onChange={(e) => setPrefs({ ...prefs, paymentMethods: e.target.checked ? [...prefs.paymentMethods, key] : prefs.paymentMethods.filter((x) => x !== key) })} />{label}</label>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Expense Categories</CardTitle>
          <CardDescription>Categories used to classify expense records.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">{prefs.expenseCategories.map((c) => <Badge key={c} variant="secondary" className="rounded-full px-3 py-1">{c}{canEdit && <button className="ml-2" onClick={() => setPrefs({ ...prefs, expenseCategories: prefs.expenseCategories.filter((x) => x !== c) })} aria-label={`Remove ${c}`}>×</button>}</Badge>)}</div>
            {canEdit && <div className="flex gap-2"><Input value={categoryInput} onChange={(e) => setCategoryInput(e.target.value)} placeholder="Add category" /><Button variant="outline" onClick={() => { const c = categoryInput.trim(); if (c && !prefs.expenseCategories.includes(c)) setPrefs({ ...prefs, expenseCategories: [...prefs.expenseCategories, c] }); setCategoryInput(""); }}>Add</Button></div>}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Customer Contacts</CardTitle>
          <CardDescription>Export customer names and phone numbers only.</CardDescription>
        </CardHeader>
        <CardContent>
          <a href="/api/customers/export" className="inline-flex h-9 items-center rounded-md bg-[#a83f21] px-4 text-sm font-medium text-white hover:bg-[#90361d]">
            Export customer contacts
          </a>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Order discount options</CardTitle><CardDescription>Set up to four preset percentages (1–20%). Discounts above 20% still require a reason.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          {discountSlots.map((slot, index) => (
            <label key={index} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <span className="text-xs text-[#806a5f]">Option {index + 1}</span>
              <input
                disabled={!canEdit}
                type="number"
                min="1"
                max="20"
                step="1"
                value={slot}
                onChange={(e) => setDiscountSlots((current) => current.map((v, i) => (i === index ? e.target.value : v)))}
                className="h-8 w-16 rounded border border-[#e6cfc0] px-2 text-sm focus:border-[#a83f21] focus:outline-none"
              />
              <span>%</span>
            </label>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Notifications</CardTitle><CardDescription>Manage notification categories and add custom notices.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {Object.entries({ lowStock: "Low stock", outOfStock: "Out of stock", unpaidOrders: "Unpaid orders", largeExpenses: "Large expenses", eventReminders: "Upcoming events", achievements: "Drink milestones" }).map(([key, label]) => <label key={key} className="flex items-center gap-2 text-sm"><input disabled={!canEdit} type="checkbox" checked={prefs.notifications[key] !== false} onChange={(e) => setPrefs({ ...prefs, notifications: { ...prefs.notifications, [key]: e.target.checked } })} />{label}</label>)}
          <div className="space-y-2">{prefs.customNotifications.map((notice) => <div key={notice} className="flex items-center justify-between rounded-md bg-[#fbf5ee] px-3 py-2 text-sm">{notice}{canEdit && <button onClick={() => setPrefs({ ...prefs, customNotifications: prefs.customNotifications.filter((x) => x !== notice) })} aria-label="Remove custom notification">×</button>}</div>)}</div>
          {canEdit && <div className="flex gap-2"><Input value={customInput} onChange={(e) => setCustomInput(e.target.value)} placeholder="Custom notification message" /><Button variant="outline" onClick={() => { const notice = customInput.trim(); if (notice) setPrefs({ ...prefs, customNotifications: [...prefs.customNotifications, notice] }); setCustomInput(""); }}>Add</Button></div>}
        </CardContent>
      </Card>
      {canEdit && <Button onClick={savePreferences} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save preference changes</Button>}
    </div>
  );
}

function ArchivedSectionsSettings({ initial }: { initial: ArchivedSections }) {
  const [sections, setSections] = useState(initial);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  const save = async () => {
    setSaving(true);
    const result = await updateArchivedSectionsAction(sections);
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error ?? "Failed to update archived sections");
      return;
    }
    toast.success("Section access updated");
    router.refresh();
  };

  const toggleClass = (enabled: boolean) =>
    cn(
      "relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors",
      enabled ? "bg-[#a83f21]" : "bg-[#d8c8bd]"
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Archived Sections</CardTitle>
        <CardDescription>
          These sections are hidden from navigation by default. Turn one on to restore access for managers and owners.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-4 rounded-lg border border-[#ead8cb] p-4">
          <div>
            <p className="font-medium text-[#31211a]">Stock &amp; Purchases</p>
            <p className="mt-1 text-xs text-[#806a5f]">Inventory, stock movements, suppliers, and purchase orders.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={sections.stockAndPurchasesEnabled}
            aria-label="Enable stock and purchases sections"
            onClick={() => setSections((current) => ({ ...current, stockAndPurchasesEnabled: !current.stockAndPurchasesEnabled }))}
            className={toggleClass(sections.stockAndPurchasesEnabled)}
          >
            <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white transition-transform", sections.stockAndPurchasesEnabled ? "translate-x-6" : "translate-x-1")} />
          </button>
        </div>
        <div className="flex items-center justify-between gap-4 rounded-lg border border-[#ead8cb] p-4">
          <div>
            <p className="font-medium text-[#31211a]">Expenses</p>
            <p className="mt-1 text-xs text-[#806a5f]">Expense records and expense reporting.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={sections.expensesEnabled}
            aria-label="Enable expenses section"
            onClick={() => setSections((current) => ({ ...current, expensesEnabled: !current.expensesEnabled }))}
            className={toggleClass(sections.expensesEnabled)}
          >
            <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white transition-transform", sections.expensesEnabled ? "translate-x-6" : "translate-x-1")} />
          </button>
        </div>
        <Button onClick={save} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save changes
        </Button>
      </CardContent>
    </Card>
  );
}

function AccountSettings() {
  const router = useRouter();
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>My Profile</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            action={async (formData) => {
              const res = await updateProfileAction(null, formData);
              if (res.ok) {
                toast.success("Profile updated");
                router.refresh();
              } else toast.error(res.error);
            }}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="p-name">Name</Label>
                <Input id="p-name" name="name" required />
              </div>
              <div>
                <Label htmlFor="p-email">Email</Label>
                <Input id="p-email" name="email" type="email" required />
              </div>
            </div>
            <Button type="submit">Save profile</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Change Password</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            action={async (formData) => {
              const res = await changePasswordAction(null, formData);
              if (res.ok) toast.success("Password changed");
              else toast.error(res.error);
            }}
          >
            <div>
              <Label htmlFor="cur-pass">Current password</Label>
              <Input id="cur-pass" name="currentPassword" type="password" required />
            </div>
            <div>
              <Label htmlFor="new-pass">New password</Label>
              <Input id="new-pass" name="newPassword" type="password" required />
            </div>
            <Button type="submit">Update password</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

