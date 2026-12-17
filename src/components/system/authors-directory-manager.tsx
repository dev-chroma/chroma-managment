'use client';

import React, { useState, useMemo } from 'react';
import { useData } from '@/lib/context/data-context';
import { AuthorProfile } from '@/types/database';
import {
  UserPlus,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  MapPin,
  Building2,
  ExternalLink,
  Download,
  ToggleLeft,
  ToggleRight,
  X,
  Save,
  BookOpen,
  FileSpreadsheet,
  Phone,
  Calendar,
} from 'lucide-react';
import { cn, calculateAgeFromDob } from '@/lib/utils';
import { TwoStepDeleteModal } from '@/components/common/two-step-delete-modal';
import { BulkImportAuthorsModal } from '@/components/system/bulk-import-authors-modal';

export function AuthorsDirectoryManager() {
  const { authors, tasks, addAuthor, updateAuthor, deleteAuthor, importAuthorsFromTasks } = useData();

  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [editingAuthor, setEditingAuthor] = useState<AuthorProfile | null>(null);
  const [deletingAuthor, setDeletingAuthor] = useState<AuthorProfile | null>(null);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);

  // Add / Edit Form fields
  const [fullName, setFullName] = useState('');
  const [penName, setPenName] = useState('');
  const [dob, setDob] = useState('');
  const [age, setAge] = useState('');
  const [institution, setInstitution] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');
  const [country, setCountry] = useState('India');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [profileLink, setProfileLink] = useState('');

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const resetForm = () => {
    setEditingAuthor(null);
    setFullName('');
    setPenName('');
    setDob('');
    setAge('');
    setInstitution('');
    setDistrict('');
    setStateName('');
    setCountry('India');
    setEmail('');
    setPhone('');
    setProfileLink('');
  };

  const startEdit = (author: AuthorProfile) => {
    setEditingAuthor(author);
    setFullName(author.full_name || '');
    setPenName(author.pen_name || '');
    setDob(author.dob || '');
    const resolvedAge = author.age ?? calculateAgeFromDob(author.dob);
    setAge(resolvedAge !== null && resolvedAge !== undefined ? String(resolvedAge) : '');
    setInstitution(author.institution || '');
    setDistrict(author.district || '');
    setStateName(author.state || '');
    setCountry(author.country || 'India');
    setEmail(author.email || '');
    setPhone(author.phone || '');
    setProfileLink(author.profile_link || '');
  };

  const handleDobChange = (val: string) => {
    setDob(val);
    const derived = calculateAgeFromDob(val);
    if (derived !== null) {
      setAge(String(derived));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;

    const parsedAge = age.trim() ? parseInt(age.trim(), 10) : null;
    const derivedAge = parsedAge && !isNaN(parsedAge) && parsedAge > 0 ? parsedAge : calculateAgeFromDob(dob);
    const payload = {
      full_name: fullName.trim(),
      pen_name: penName.trim() || null,
      dob: dob.trim() || null,
      age: derivedAge,
      institution: institution.trim() || null,
      district: district.trim() || null,
      state: stateName.trim() || null,
      country: country.trim() || 'India',
      email: email.trim() || null,
      phone: phone.trim() || null,
      profile_link: profileLink.trim() || null,
      is_active: editingAuthor ? editingAuthor.is_active : true,
    };

    if (editingAuthor) {
      await updateAuthor(editingAuthor.id, payload);
      showNotice(`Updated author "${payload.full_name}" in directory.`);
    } else {
      await addAuthor(payload);
      showNotice(`Saved author "${payload.full_name}" — now appears in auto-name dropdown.`);
    }
    resetForm();
  };

  const handleImportFromTasks = async () => {
    const count = await importAuthorsFromTasks();
    if (count > 0) {
      showNotice(`Imported ${count} new ${count === 1 ? 'author' : 'authors'} from existing writings.`);
    } else {
      showNotice('All authors from existing writings are already saved in the directory.');
    }
  };

  // Count writings per author name (case-insensitive)
  const writingsCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (t.is_archived) continue;
      const key = (t.author_name || '').trim().toLowerCase();
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [tasks]);

  const filteredAuthors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return authors;
    return authors.filter(
      (a) =>
        a.full_name.toLowerCase().includes(q) ||
        (a.pen_name && a.pen_name.toLowerCase().includes(q)) ||
        (a.institution && a.institution.toLowerCase().includes(q)) ||
        (a.district && a.district.toLowerCase().includes(q)) ||
        (a.state && a.state.toLowerCase().includes(q)) ||
        (a.country && a.country.toLowerCase().includes(q)) ||
        (a.email && a.email.toLowerCase().includes(q)) ||
        (a.phone && a.phone.toLowerCase().includes(q)) ||
        (a.dob && a.dob.toLowerCase().includes(q))
    );
  }, [authors, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-card border border-border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-sm text-foreground flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary" />
            <span>Registered Youth Authors Directory ({authors.length})</span>
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Authors saved here automatically appear in the name dropdown when adding or editing writings, and feed Age &amp; Geographical metrics in the Writings Report.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setIsBulkImportOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Bulk Import Excel / CSV</span>
          </button>

          <button
            type="button"
            onClick={handleImportFromTasks}
            className="px-3.5 py-2 rounded-xl border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Import from Existing Writings</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Add / Edit Author Form */}
        <div className="bg-card border border-border rounded-2xl p-5 space-y-4 h-fit">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <h4 className="font-bold text-sm text-foreground flex items-center gap-1.5">
              <UserPlus className="h-4 w-4 text-primary" />
              <span>{editingAuthor ? 'Edit Author Profile' : 'Add New Author'}</span>
            </h4>
            {editingAuthor && (
              <button
                type="button"
                onClick={resetForm}
                className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-foreground mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Muhammed Midlaj"
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-foreground mb-1">DOB (Date of Birth)</label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => handleDobChange(e.target.value)}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block font-semibold text-foreground mb-1">Age (Years)</label>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="Auto from DOB"
                  className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-foreground mb-1">Pen Name</label>
              <input
                type="text"
                value={penName}
                onChange={(e) => setPenName(e.target.value)}
                placeholder="Optional"
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block font-semibold text-foreground mb-1">School / Institution</label>
              <input
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g. Darul Huda / Crescent Public School"
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-foreground mb-1">District</label>
                <input
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="e.g. Malappuram"
                  className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block font-semibold text-foreground mb-1">State</label>
                <input
                  type="text"
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  placeholder="e.g. Kerala"
                  className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-foreground mb-1">Country</label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="India"
                  className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block font-semibold text-foreground mb-1">Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91..."
                  className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-foreground mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="author@example.com"
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block font-semibold text-foreground mb-1">Author Profile Link</label>
              <input
                type="url"
                value={profileLink}
                onChange={(e) => setProfileLink(e.target.value)}
                placeholder="https://www.chromadiaries.in/profile/..."
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary font-mono text-[11px]"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-primary/90 transition-all cursor-pointer shadow-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{editingAuthor ? 'Update Author Profile' : 'Save Author to Directory'}</span>
            </button>
          </form>
        </div>

        {/* Saved Authors List */}
        <div className="lg:col-span-2 bg-card border border-border rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border">
            <h4 className="font-bold text-sm text-foreground">
              Saved Authors ({filteredAuthors.length})
            </h4>
            <div className="flex items-center gap-2 bg-muted/40 border border-border rounded-xl px-3 py-1.5 w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, school, district..."
                className="bg-transparent border-none outline-none w-full text-xs text-foreground placeholder:text-muted-foreground"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {filteredAuthors.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-xs text-muted-foreground">
              <p className="font-semibold text-foreground">No authors saved yet</p>
              <p>Add an author on the left or click &quot;Import from Existing Writings&quot; above.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground font-bold">
                    <th className="py-2.5 px-3">Author &amp; Contact</th>
                    <th className="py-2.5 px-3 text-center">DOB / Age</th>
                    <th className="py-2.5 px-3">School &amp; Location</th>
                    <th className="py-2.5 px-3 text-center">Writings</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredAuthors.map((author) => {
                    const count = writingsCountMap.get(author.full_name.trim().toLowerCase()) || 0;
                    const loc = [author.district, author.state, author.country].filter(Boolean).join(', ');
                    const displayAge = author.age ?? calculateAgeFromDob(author.dob);
                    return (
                      <tr
                        key={author.id}
                        className={cn(
                          'hover:bg-muted/30 transition-colors',
                          !author.is_active && 'opacity-55'
                        )}
                      >
                        <td className="py-3 px-3">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <span>{author.full_name}</span>
                            {author.profile_link && (
                              <a
                                href={author.profile_link}
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary hover:opacity-80"
                                title="Open author profile"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                          {author.pen_name && (
                            <div className="text-[10px] text-muted-foreground">Pen: {author.pen_name}</div>
                          )}
                          {author.phone && (
                            <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                              <Phone className="h-2.5 w-2.5 shrink-0" />
                              <span>{author.phone}</span>
                            </div>
                          )}
                          {author.email && (
                            <div className="text-[10px] text-muted-foreground">{author.email}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-mono">
                          {author.dob ? (
                            <div className="space-y-0.5">
                              <div className="text-[11px] font-semibold text-foreground flex items-center justify-center gap-1">
                                <Calendar className="h-2.5 w-2.5 text-muted-foreground" />
                                <span>{author.dob}</span>
                              </div>
                              {displayAge && (
                                <div className="text-[10px] text-muted-foreground">{displayAge} yrs</div>
                              )}
                            </div>
                          ) : displayAge ? (
                            <span className="font-semibold">{displayAge}y</span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {author.institution && (
                            <div className="text-[11px] font-medium text-foreground flex items-center gap-1">
                              <Building2 className="h-3 w-3 text-muted-foreground shrink-0" />
                              <span>{author.institution}</span>
                            </div>
                          )}
                          {loc && (
                            <div className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span>{loc}</span>
                            </div>
                          )}
                          {!author.institution && !loc && <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-mono font-bold text-[11px]">
                            {count}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateAuthor(author.id, { is_active: !author.is_active })}
                              className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                              title={author.is_active ? 'Deactivate author' : 'Activate author'}
                            >
                              {author.is_active ? (
                                <ToggleRight className="h-4 w-4 text-emerald-500" />
                              ) : (
                                <ToggleLeft className="h-4 w-4 text-muted-foreground" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(author)}
                              className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                              title="Edit author"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingAuthor(author)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 cursor-pointer"
                              title="Delete author"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {isBulkImportOpen && (
        <BulkImportAuthorsModal
          isOpen={isBulkImportOpen}
          onClose={() => setIsBulkImportOpen(false)}
          onSuccess={({ added, updated, skipped }) => {
            const parts: string[] = [];
            if (added > 0) parts.push(`${added} added`);
            if (updated > 0) parts.push(`${updated} updated`);
            if (skipped > 0) parts.push(`${skipped} skipped`);
            showNotice(
              parts.length > 0
                ? `Bulk author import complete: ${parts.join(', ')}.`
                : 'No new authors were imported.'
            );
          }}
        />
      )}

      {deletingAuthor && (
        <TwoStepDeleteModal
          isOpen={Boolean(deletingAuthor)}
          title="Delete Author Profile"
          itemTitle={deletingAuthor.full_name}
          itemDetails={`${deletingAuthor.institution || 'Independent Author'} · ${deletingAuthor.district || 'No district'}`}
          onClose={() => setDeletingAuthor(null)}
          onConfirmDelete={async () => {
            await deleteAuthor(deletingAuthor.id);
            showNotice(`Deleted author "${deletingAuthor.full_name}" from directory.`);
            setDeletingAuthor(null);
          }}
        />
      )}
    </div>
  );
}
