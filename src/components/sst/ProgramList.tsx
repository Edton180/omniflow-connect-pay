/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Programas e documentos de uma empresa atendida (PGR, PGRTR, PAE, declaração de ausência de
 * risco e levantamento preliminar). Rascunho editável, emissão (o servidor congela inventário e
 * plano de ação naquela data), renovação em nova versão e impressão/PDF com a logo da conta.
 * Revisão opcional antes da emissão (o revisor recebe uma tarefa) e laudo externo com o PDF anexado.
 */
import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Ban, FileCheck2, FileText, Loader2, Paperclip, Pencil, Plus, Printer, RefreshCw, Send, Trash2, Undo2, X } from "lucide-react";
import { fmtDate } from "@/lib/sst";
import { draftSnapshot, printProgram, PROGRAM_KINDS, PROGRAM_STATUS, validity, type ProgramKind, type Section, type SstProgram } from "@/lib/sst-programs";

const NONE = "__none";

export function ProgramList({ companyId, tenantId, defaultResponsible }: { companyId: string; tenantId: string; defaultResponsible?: string | null }) {
  const [items, setItems] = useState<SstProgram[]>([]);
  const [pros, setPros] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<Partial<SstProgram> | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [review, setReview] = useState<{ p: SstProgram; mode: "send" | "return"; reviewer: string; note: string } | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [p, pr] = await Promise.all([
      db.from("sst_programs").select("*").eq("company_id", companyId).order("created_at", { ascending: false }),
      db.from("sst_professionals").select("id, name").eq("is_active", true).order("name"),
    ]);
    if (p.error) toast.error(p.error.message);
    setItems((p.data as SstProgram[]) || []);
    setPros((pr.data as any[]) || []);
    setLoading(false);
  }, [companyId]);
  useEffect(() => { load(); }, [load]);

  const create = (kind: ProgramKind) => {
    const k = PROGRAM_KINDS[kind];
    setEdit({ kind, title: k.title, responsible_id: defaultResponsible ?? null, sections: k.sections.map((s) => ({ ...s })) });
  };

  const createExternal = () => setEdit({ kind: "ltcat", title: "Laudo externo", external: true, responsible_id: defaultResponsible ?? null, sections: [] });

  const upload = async (file: File | undefined) => {
    if (!file || !edit) return;
    if (file.type !== "application/pdf") { toast.error("Envie o laudo em PDF."); return; }
    setUploading(true);
    const path = `${tenantId}/${crypto.randomUUID()}.pdf`;
    const { error } = await db.storage.from("sst-docs").upload(path, file, { contentType: "application/pdf" });
    setUploading(false);
    if (error) { toast.error(error.message); return; }
    setEdit({ ...edit, attachment_url: `/files/sst-docs/${path}` });
  };

  const sendReview = async () => {
    if (!review) return;
    if (review.mode === "send" && !review.reviewer) { toast.error("Escolha o revisor."); return; }
    setBusy(review.p.id);
    const { error } = await db.from("sst_programs").update(review.mode === "send" ? { status: "review", reviewer_id: review.reviewer } : { status: "draft", review_note: review.note.trim() || null }).eq("id", review.p.id);
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(review.mode === "send" ? "Enviado para revisão. O revisor recebeu uma tarefa em Tarefas." : "Devolvido para rascunho.");
    setReview(null);
    load();
  };

  const save = async () => {
    if (!edit) return;
    if (!edit.title?.trim()) { toast.error("Dê um título ao documento."); return; }
    setSaving(true);
    const values = { title: edit.title.trim(), responsible_id: edit.responsible_id || null, valid_from: edit.valid_from || null, valid_until: edit.valid_until || null, sections: (edit.sections || []).filter((s) => s.title.trim() || s.body.trim()), revision_note: edit.revision_note || null, attachment_url: edit.attachment_url || null };
    const { error } = edit.id
      ? await db.from("sst_programs").update(values).eq("id", edit.id)
      : await db.from("sst_programs").insert({ ...values, kind: edit.kind, external: !!edit.external, previous_id: edit.previous_id ?? null, tenant_id: tenantId, company_id: companyId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Rascunho salvo.");
    setEdit(null);
    load();
  };

  const issue = async (p: SstProgram) => {
    if (!p.responsible_id) { toast.error("Escolha o responsável técnico antes de emitir."); setEdit(p); return; }
    if (p.external && !p.attachment_url) { toast.error("Anexe o PDF do laudo externo antes de emitir."); setEdit(p); return; }
    if (!window.confirm(`${p.status === "review" ? "Aprovar e emitir" : "Emitir"} "${p.title}" versão ${p.version}? ${p.external ? "O laudo externo passa a valer e" : "O inventário e o plano de ação de hoje ficam gravados no documento e"} ele não poderá mais ser editado.`)) return;
    setBusy(p.id);
    const { error } = await db.from("sst_programs").update({ status: "issued" }).eq("id", p.id);
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success("Documento emitido.");
    load();
  };

  const renew = async (p: SstProgram) => {
    setBusy(p.id);
    const { error } = await db.from("sst_programs").insert({ tenant_id: tenantId, company_id: companyId, kind: p.kind, title: p.title, previous_id: p.id, revision_note: "Revisão periódica", external: !!p.external });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(`Versão ${p.version + 1} criada como rascunho, com o texto da anterior.`);
    load();
  };

  const cancel = async (p: SstProgram) => {
    if (!window.confirm(`Cancelar "${p.title}" versão ${p.version}? Ele continua no histórico, marcado como cancelado.`)) return;
    const { error } = await db.from("sst_programs").update({ status: "canceled" }).eq("id", p.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const remove = async (p: SstProgram) => {
    if (!window.confirm(`Excluir o rascunho "${p.title}"?`)) return;
    const { error } = await db.from("sst_programs").delete().eq("id", p.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const print = async (p: SstProgram) => {
    if (p.external) {
      if (p.attachment_url) window.open(p.attachment_url, "_blank", "noopener");
      else toast.error("Este laudo externo ainda não tem PDF anexado.");
      return;
    }
    // A janela abre já no clique: depois de esperar os dados o navegador bloquearia o pop-up
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) { toast.error("Libere as janelas pop-up para imprimir."); return; }
    w.document.write("<p style='font-family:sans-serif'>Montando o documento…</p>");
    setBusy(p.id);
    try {
      const [snap, t] = await Promise.all([
        p.status === "issued" && p.snapshot ? Promise.resolve(p.snapshot) : draftSnapshot(companyId, p.responsible_id),
        db.from("tenants").select("name, logo_url").eq("id", tenantId).maybeSingle(),
      ]);
      // Histórico: só as versões anteriores deste documento (cadeia de previous_id)
      const history: SstProgram[] = [];
      let cur: SstProgram | undefined = p;
      while (cur && history.length < 50) {
        history.unshift(cur);
        const prev: string | null = cur.previous_id;
        cur = items.find((x) => x.id === prev);
      }
      w.document.open();
      printProgram(w, p, snap, { name: (t.data as any)?.name ?? "", logo_url: (t.data as any)?.logo_url ?? null }, history.filter((h) => h.status !== "canceled"));
    } catch (e) {
      w.close();
      toast.error((e as Error).message);
    } finally { setBusy(null); }
  };

  const setSection = (i: number, s: Partial<Section>) => setEdit((e) => e && ({ ...e, sections: (e.sections || []).map((x, j) => (j === i ? { ...x, ...s } : x)) }));
  const moveSection = (i: number, d: number) => setEdit((e) => {
    if (!e) return e;
    const list = [...(e.sections || [])];
    [list[i], list[i + d]] = [list[i + d], list[i]];
    return { ...e, sections: list };
  });

  const proName = (id: string | null) => pros.find((p) => p.id === id)?.name;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">O documento emitido grava o inventário de riscos e o plano de ação daquela data.</p>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm"><Plus className="h-4 w-4 mr-1" />Novo documento</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(Object.keys(PROGRAM_KINDS) as ProgramKind[]).map((k) => <DropdownMenuItem key={k} onClick={() => create(k)}>{PROGRAM_KINDS[k].label}</DropdownMenuItem>)}
            <DropdownMenuItem onClick={createExternal}><Paperclip className="h-4 w-4 mr-2" />Laudo externo (anexar PDF)</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : items.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Nenhum documento ainda. Comece pelo PGR em "Novo documento".</CardContent></Card>
      ) : (
        <Card><CardContent className="divide-y p-0">
          {items.map((p) => {
            const next = items.find((x) => x.previous_id === p.id);
            const replaced = next?.status === "issued";
            const v = replaced ? null : validity(p);
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className={cn("font-medium", p.status === "canceled" && "line-through text-muted-foreground")}>{p.title} <span className="text-xs text-muted-foreground font-normal">v{p.version}</span></p>
                  <p className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 mt-0.5">
                    <span>{PROGRAM_KINDS[p.kind]?.label}</span>
                    {p.valid_from && <span>Vigência {fmtDate(p.valid_from)}{p.valid_until ? ` a ${fmtDate(p.valid_until)}` : ""}</span>}
                    {v === "expired" && <span className="text-destructive font-medium">Vencido</span>}
                    {v === "soon" && <span className="text-amber-600 font-medium">Vence em breve</span>}
                    {replaced && <span>Substituído pela v{next.version}</span>}
                    {proName(p.responsible_id) && <span>Responsável: {proName(p.responsible_id)}</span>}
                    {p.revision_note && <span>Revisão: {p.revision_note}</span>}
                    {p.auth_code && <span>Código de autenticidade: {p.auth_code}</span>}
                    {p.external && <span>Laudo externo{p.attachment_url ? " (PDF anexado)" : " sem PDF"}</span>}
                    {p.reviewer_id && <span>Revisor: {proName(p.reviewer_id)}{p.reviewed_at && p.status === "issued" ? ` · aprovado em ${fmtDate(p.reviewed_at)}` : ""}</span>}
                    {p.status === "draft" && p.review_note && <span className="text-amber-600">Devolvido: {p.review_note}</span>}
                  </p>
                </div>
                <span className={cn("rounded-full px-2 py-0.5 text-xs", PROGRAM_STATUS[p.status].tone)}>{PROGRAM_STATUS[p.status].label}</span>
                <Button size="sm" variant="outline" onClick={() => print(p)} disabled={busy === p.id} aria-label={p.status === "issued" ? "Imprimir ou salvar PDF" : "Prévia"}>
                  {busy === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}<span className="ml-1 hidden sm:inline">{p.status === "issued" ? "PDF" : "Prévia"}</span>
                </Button>
                {p.status === "draft" && <>
                  <Button size="sm" variant="outline" onClick={() => setReview({ p, mode: "send", reviewer: p.reviewer_id || "", note: "" })} disabled={busy === p.id}><Send className="h-4 w-4 mr-1" />Revisão</Button>
                  <Button size="sm" onClick={() => issue(p)} disabled={busy === p.id}><FileCheck2 className="h-4 w-4 mr-1" />Emitir</Button>
                  <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEdit(p)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></Button>
                </>}
                {p.status === "review" && <>
                  <Button size="sm" onClick={() => issue(p)} disabled={busy === p.id}><FileCheck2 className="h-4 w-4 mr-1" />Aprovar e emitir</Button>
                  <Button size="sm" variant="outline" onClick={() => setReview({ p, mode: "return", reviewer: "", note: "" })} disabled={busy === p.id}><Undo2 className="h-4 w-4 mr-1" />Devolver</Button>
                </>}
                {p.status === "issued" && <>
                  {!next && <Button size="sm" variant="outline" onClick={() => renew(p)} disabled={busy === p.id}><RefreshCw className="h-4 w-4 mr-1" />Renovar</Button>}
                  <Button size="icon" variant="ghost" aria-label="Cancelar documento" onClick={() => cancel(p)}><Ban className="h-4 w-4" /></Button>
                </>}
              </div>
            );
          })}
        </CardContent></Card>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{edit?.id ? `Editar rascunho (v${edit.version})` : edit?.external ? "Novo laudo externo" : `Novo: ${edit?.kind ? PROGRAM_KINDS[edit.kind].label : ""}`}</DialogTitle></DialogHeader>
          {edit && (
            <div className="grid gap-3">
              <div className="space-y-1"><Label>Título</Label><Input value={edit.title || ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-1">
                  <Label>Responsável técnico</Label>
                  <Select value={edit.responsible_id || NONE} onValueChange={(v) => setEdit({ ...edit, responsible_id: v === NONE ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={NONE}>—</SelectItem>{pros.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label>Vigência a partir de</Label><Input type="date" value={edit.valid_from?.slice(0, 10) || ""} onChange={(e) => setEdit({ ...edit, valid_from: e.target.value })} /></div>
                <div className="space-y-1"><Label>Válido até</Label><Input type="date" value={edit.valid_until?.slice(0, 10) || ""} placeholder="2 anos" onChange={(e) => setEdit({ ...edit, valid_until: e.target.value })} /></div>
              </div>
              <p className="text-xs text-muted-foreground -mt-1">Em branco: começa no dia da emissão{edit.kind === "pgr" || edit.kind === "pgrtr" ? " e vale 2 anos" : ""}.</p>
              {(edit.version ?? 1) > 1 || edit.previous_id ? (
                <div className="space-y-1"><Label>O que mudou nesta versão</Label><Input value={edit.revision_note || ""} onChange={(e) => setEdit({ ...edit, revision_note: e.target.value })} /></div>
              ) : null}
              {edit.external ? (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <Label>Tipo do laudo</Label>
                    <Select value={edit.kind} onValueChange={(v) => setEdit({ ...edit, kind: v as ProgramKind })} disabled={!!edit.id}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{(Object.keys(PROGRAM_KINDS) as ProgramKind[]).map((k) => <SelectItem key={k} value={k}>{PROGRAM_KINDS[k].label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <Label htmlFor="laudo-pdf">PDF do laudo</Label>
                  <Input id="laudo-pdf" type="file" accept="application/pdf" disabled={uploading} onChange={(e) => upload(e.target.files?.[0])} />
                  {uploading && <p className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Enviando…</p>}
                  {edit.attachment_url && <a className="text-sm underline" href={edit.attachment_url} target="_blank" rel="noopener noreferrer">Ver PDF anexado</a>}
                  <p className="text-xs text-muted-foreground">Use para laudos feitos por outro prestador: ficam na lista com a vigência e entram no painel de documentos a vencer.</p>
                </div>
              ) : (
              <div className="space-y-2">
                <Label>Seções do texto</Label>
                {(edit.sections || []).map((s, i, all) => (
                  <div key={i} className="rounded-md border p-2 space-y-2">
                    <div className="flex items-center gap-1">
                      <Input value={s.title} placeholder="Título da seção" aria-label={`Título da seção ${i + 1}`} onChange={(e) => setSection(i, { title: e.target.value })} />
                      <Button size="icon" variant="ghost" aria-label="Subir" disabled={i === 0} onClick={() => moveSection(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" aria-label="Descer" disabled={i === all.length - 1} onClick={() => moveSection(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" aria-label="Remover seção" onClick={() => setEdit({ ...edit, sections: all.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>
                    </div>
                    <Textarea rows={3} value={s.body} aria-label={`Texto da seção ${i + 1}`} onChange={(e) => setSection(i, { body: e.target.value })} />
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={() => setEdit({ ...edit, sections: [...(edit.sections || []), { title: "", body: "" }] })}><Plus className="h-4 w-4 mr-1" />Seção</Button>
                {edit.kind && (PROGRAM_KINDS[edit.kind].risks || PROGRAM_KINDS[edit.kind].actions) && (
                  <p className="text-xs text-muted-foreground">A identificação da empresa, a matriz de risco, o inventário{PROGRAM_KINDS[edit.kind].actions ? ", o plano de ação" : ""} e a assinatura entram sozinhos no documento.</p>
                )}
              </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Fechar</Button>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar rascunho</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!review} onOpenChange={(o) => !o && setReview(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{review?.mode === "send" ? "Enviar para revisão" : "Devolver para rascunho"}</DialogTitle></DialogHeader>
          {review && (review.mode === "send" ? (
            <div className="space-y-1">
              <Label>Revisor</Label>
              <Select value={review.reviewer || NONE} onValueChange={(v) => setReview({ ...review, reviewer: v === NONE ? "" : v })}>
                <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent><SelectItem value={NONE}>—</SelectItem>{pros.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">O revisor recebe a tarefa em Tarefas. Enquanto estiver em revisão, o documento não é editado: ele aprova e emite, ou devolve com uma observação.</p>
            </div>
          ) : (
            <div className="space-y-1">
              <Label>O que precisa mudar</Label>
              <Textarea rows={3} value={review.note} onChange={(e) => setReview({ ...review, note: e.target.value })} />
            </div>
          ))}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReview(null)}>Cancelar</Button>
            <Button onClick={sendReview} disabled={!!busy}>{review?.mode === "send" ? "Enviar" : "Devolver"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
