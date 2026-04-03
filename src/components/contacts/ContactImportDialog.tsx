 import { useState } from "react";
 import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
 import { Button } from "@/components/ui/button";
 import { Input } from "@/components/ui/input";
 import { Label } from "@/components/ui/label";
 import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
 import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
 import { Alert, AlertDescription } from "@/components/ui/alert";
 import { Badge } from "@/components/ui/badge";
 import { ScrollArea } from "@/components/ui/scroll-area";
 import { Progress } from "@/components/ui/progress";
 import { useToast } from "@/hooks/use-toast";
 import { supabase } from "@/integrations/supabase/client";
 import { useAuth } from "@/hooks/useAuth";
 import { 
   Upload, 
   FileSpreadsheet, 
   RefreshCw, 
   AlertCircle, 
   CheckCircle, 
   Download,
   Loader2,
   Users,
   Phone,
   Mail,
   MessageSquare
 } from "lucide-react";
 
 interface ContactImportDialogProps {
   open: boolean;
   onOpenChange: (open: boolean) => void;
   onSuccess: () => void;
 }
 
 interface ParsedContact {
   name: string;
   phone?: string;
   email?: string;
   tags?: string[];
   valid: boolean;
   error?: string;
 }
 
 export function ContactImportDialog({ open, onOpenChange, onSuccess }: ContactImportDialogProps) {
   const { toast } = useToast();
   const { user, roles, isSuperAdmin, effectiveTenantId } = useAuth();
   const [activeTab, setActiveTab] = useState("file");
   const [file, setFile] = useState<File | null>(null);
   const [parsedContacts, setParsedContacts] = useState<ParsedContact[]>([]);
   const [importing, setImporting] = useState(false);
   const [syncing, setSyncing] = useState(false);
   const [progress, setProgress] = useState(0);
   const [selectedTenantId, setSelectedTenantId] = useState<string>("");
   const [tenants, setTenants] = useState<any[]>([]);
 
   // Load tenants for super admin
   const loadTenants = async () => {
     if (isSuperAdmin) {
       const { data } = await supabase.from("tenants").select("id, name").order("name");
       setTenants(data || []);
     }
   };
 
   const getTenantId = async (): Promise<string | null> => {
     if (isSuperAdmin && selectedTenantId) {
       return selectedTenantId;
     }
     
     const role = roles.find(r => r.tenant_id);
     return role?.tenant_id || effectiveTenantId || null;
   };
 
   const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
     const selectedFile = e.target.files?.[0];
     if (!selectedFile) return;
 
     setFile(selectedFile);
     setParsedContacts([]);
 
     const extension = selectedFile.name.split('.').pop()?.toLowerCase();
 
     if (extension === 'csv') {
       await parseCSV(selectedFile);
     } else if (extension === 'vcf') {
       await parseVCard(selectedFile);
     } else if (extension === 'json') {
       await parseJSON(selectedFile);
     } else {
       toast({
         title: "Formato não suportado",
         description: "Use arquivos CSV, VCF ou JSON",
         variant: "destructive",
       });
     }
   };
 
   const parseCSV = async (file: File) => {
     const text = await file.text();
     const lines = text.split('\n').filter(line => line.trim());
     
     if (lines.length < 2) {
       toast({ title: "Arquivo vazio", variant: "destructive" });
       return;
     }
 
     const headers = lines[0].toLowerCase().split(',').map(h => h.trim().replace(/"/g, ''));
     const nameIndex = headers.findIndex(h => h.includes('name') || h.includes('nome'));
     const phoneIndex = headers.findIndex(h => h.includes('phone') || h.includes('telefone') || h.includes('celular'));
     const emailIndex = headers.findIndex(h => h.includes('email') || h.includes('e-mail'));
     const tagsIndex = headers.findIndex(h => h.includes('tags') || h.includes('etiquetas'));
 
     const contacts: ParsedContact[] = [];
 
     for (let i = 1; i < lines.length; i++) {
       const values = lines[i].split(',').map(v => v.trim().replace(/"/g, ''));
       
       const name = nameIndex >= 0 ? values[nameIndex] : '';
       const phone = phoneIndex >= 0 ? normalizePhone(values[phoneIndex]) : '';
       const email = emailIndex >= 0 ? values[emailIndex] : '';
       const tags = tagsIndex >= 0 && values[tagsIndex] ? values[tagsIndex].split(';') : [];
 
       if (!name && !phone && !email) continue;
 
       const contact: ParsedContact = {
         name: name || `Contato ${phone || email}`,
         phone: phone || undefined,
         email: email || undefined,
         tags: tags.length > 0 ? tags : undefined,
         valid: true,
       };
 
       // Validate
       if (!contact.name) {
         contact.valid = false;
         contact.error = "Nome obrigatório";
       }
 
       contacts.push(contact);
     }
 
     setParsedContacts(contacts);
   };
 
   const parseVCard = async (file: File) => {
     const text = await file.text();
     const vcards = text.split('BEGIN:VCARD').filter(v => v.trim());
     const contacts: ParsedContact[] = [];
 
     for (const vcard of vcards) {
       const lines = vcard.split('\n');
       let name = '';
       let phone = '';
       let email = '';
 
       for (const line of lines) {
         if (line.startsWith('FN:')) {
           name = line.substring(3).trim();
         } else if (line.startsWith('TEL') || line.includes('TEL:')) {
           const match = line.match(/[\d+\-\s()]+/);
           if (match) phone = normalizePhone(match[0]);
         } else if (line.startsWith('EMAIL') || line.includes('EMAIL:')) {
           const match = line.match(/[\w.+-]+@[\w.-]+\.\w+/);
           if (match) email = match[0];
         }
       }
 
       if (name || phone || email) {
         contacts.push({
           name: name || `Contato ${phone || email}`,
           phone: phone || undefined,
           email: email || undefined,
           valid: !!name || !!phone || !!email,
         });
       }
     }
 
     setParsedContacts(contacts);
   };
 
   const parseJSON = async (file: File) => {
     try {
       const text = await file.text();
       const data = JSON.parse(text);
       const contactsArray = Array.isArray(data) ? data : data.contacts || data.data || [];
 
       const contacts: ParsedContact[] = contactsArray.map((c: any) => ({
         name: c.name || c.nome || c.displayName || '',
         phone: c.phone || c.telefone || c.phoneNumber ? normalizePhone(c.phone || c.telefone || c.phoneNumber) : undefined,
         email: c.email || c.emailAddress || undefined,
         tags: c.tags || c.labels || undefined,
         valid: !!(c.name || c.nome || c.displayName),
       }));
 
       setParsedContacts(contacts.filter((c: ParsedContact) => c.name || c.phone || c.email));
     } catch (error) {
       toast({ title: "Erro ao processar JSON", variant: "destructive" });
     }
   };
 
   const normalizePhone = (phone: string): string => {
     if (!phone) return '';
     let cleaned = phone.replace(/[^\d+]/g, '');
     if (cleaned.startsWith('55') && cleaned.length >= 12) {
       return '+' + cleaned;
     }
     if (cleaned.length === 11 || cleaned.length === 10) {
       return '+55' + cleaned;
     }
     if (!cleaned.startsWith('+')) {
       return '+' + cleaned;
     }
     return cleaned;
   };
 
   const importContacts = async () => {
     const tenantId = await getTenantId();
     if (!tenantId) {
       toast({ title: "Selecione uma empresa", variant: "destructive" });
       return;
     }
 
     const validContacts = parsedContacts.filter(c => c.valid);
     if (validContacts.length === 0) {
       toast({ title: "Nenhum contato válido", variant: "destructive" });
       return;
     }
 
     setImporting(true);
     setProgress(0);
 
     let imported = 0;
     let errors = 0;
 
     for (let i = 0; i < validContacts.length; i++) {
       const contact = validContacts[i];
 
       try {
         // Check for duplicates
         let query = supabase.from("contacts").select("id").eq("tenant_id", tenantId);
         
         if (contact.phone) {
           query = query.eq("phone", contact.phone);
         } else if (contact.email) {
           query = query.eq("email", contact.email);
         }
 
         const { data: existing } = await query.maybeSingle();
 
         if (existing) {
           // Update existing
           await supabase.from("contacts").update({
             name: contact.name,
             email: contact.email,
             tags: contact.tags,
           }).eq("id", existing.id);
         } else {
           // Insert new
           await supabase.from("contacts").insert({
             name: contact.name,
             phone: contact.phone,
             email: contact.email,
             tags: contact.tags,
             tenant_id: tenantId,
           });
         }
         imported++;
       } catch (error) {
         errors++;
       }
 
       setProgress(Math.round(((i + 1) / validContacts.length) * 100));
     }
 
     setImporting(false);
 
     toast({
       title: "Importação concluída",
       description: `${imported} contatos importados${errors > 0 ? `, ${errors} erros` : ''}`,
     });
 
     onSuccess();
     onOpenChange(false);
   };
 
   const syncFromChannel = async (channelType: string) => {
     const tenantId = await getTenantId();
     if (!tenantId) {
       toast({ title: "Selecione uma empresa", variant: "destructive" });
       return;
     }
 
     setSyncing(true);
 
     try {
       // Get channel
       const { data: channels } = await supabase
         .from("channels")
         .select("*")
         .eq("tenant_id", tenantId)
         .eq("type", channelType)
         .eq("status", "active");
 
       if (!channels || channels.length === 0) {
         toast({
           title: "Canal não encontrado",
           description: `Nenhum canal ${channelType} ativo encontrado`,
           variant: "destructive",
         });
         return;
       }
 
       // Get existing contacts from tickets
       const { data: tickets } = await supabase
         .from("tickets")
         .select("contact_id, contacts(id, name, phone, email, metadata)")
         .eq("tenant_id", tenantId)
         .eq("channel", channelType);
 
       const uniqueContacts = new Map();
       tickets?.forEach((ticket: any) => {
         if (ticket.contacts && !uniqueContacts.has(ticket.contacts.id)) {
           uniqueContacts.set(ticket.contacts.id, ticket.contacts);
         }
       });
 
       toast({
         title: "Sincronização concluída",
         description: `${uniqueContacts.size} contatos encontrados do ${channelType}`,
       });
 
       onSuccess();
     } catch (error: any) {
       toast({
         title: "Erro na sincronização",
         description: error.message,
         variant: "destructive",
       });
     } finally {
       setSyncing(false);
     }
   };
 
   const downloadTemplate = () => {
     const template = `nome,telefone,email,tags
 João Silva,+5511999999999,joao@email.com,cliente;vip
 Maria Santos,+5521988888888,maria@email.com,lead
 Pedro Costa,+5531977777777,,prospect`;
 
     const blob = new Blob([template], { type: 'text/csv;charset=utf-8;' });
     const url = URL.createObjectURL(blob);
     const a = document.createElement('a');
     a.href = url;
     a.download = 'modelo_contatos.csv';
     a.click();
   };
 
   const validCount = parsedContacts.filter(c => c.valid).length;
   const invalidCount = parsedContacts.filter(c => !c.valid).length;
 
   return (
     <Dialog open={open} onOpenChange={onOpenChange}>
       <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
         <DialogHeader>
           <DialogTitle className="flex items-center gap-2">
             <Upload className="h-5 w-5" />
             Importar Contatos
           </DialogTitle>
           <DialogDescription>
             Importe contatos via arquivo ou sincronize dos canais
           </DialogDescription>
         </DialogHeader>
 
         {isSuperAdmin && (
           <div className="mb-4">
             <Label>Empresa</Label>
             <select
               className="w-full p-2 border rounded-md mt-1"
               value={selectedTenantId}
               onChange={(e) => setSelectedTenantId(e.target.value)}
               onFocus={loadTenants}
             >
               <option value="">Selecione uma empresa</option>
               {tenants.map((t) => (
                 <option key={t.id} value={t.id}>{t.name}</option>
               ))}
             </select>
           </div>
         )}
 
         <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 overflow-hidden flex flex-col">
           <TabsList className="grid w-full grid-cols-2">
             <TabsTrigger value="file">
               <FileSpreadsheet className="h-4 w-4 mr-2" />
               Arquivo
             </TabsTrigger>
             <TabsTrigger value="sync">
               <RefreshCw className="h-4 w-4 mr-2" />
               Sincronizar
             </TabsTrigger>
           </TabsList>
 
           <TabsContent value="file" className="flex-1 overflow-auto space-y-4 mt-4">
             <div className="flex gap-2">
               <div className="flex-1">
                 <Label htmlFor="file-upload" className="cursor-pointer">
                   <div className="border-2 border-dashed rounded-lg p-6 text-center hover:bg-muted/50 transition-colors">
                     <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                     <p className="text-sm font-medium">
                       {file ? file.name : "Clique para selecionar arquivo"}
                     </p>
                     <p className="text-xs text-muted-foreground mt-1">
                       CSV, VCF (vCard) ou JSON
                     </p>
                   </div>
                 </Label>
                 <Input
                   id="file-upload"
                   type="file"
                   accept=".csv,.vcf,.json"
                   className="hidden"
                   onChange={handleFileChange}
                 />
               </div>
               <Button variant="outline" onClick={downloadTemplate}>
                 <Download className="h-4 w-4 mr-2" />
                 Modelo CSV
               </Button>
             </div>
 
             {parsedContacts.length > 0 && (
               <>
                 <div className="flex gap-4">
                   <Badge variant="default" className="gap-1">
                     <CheckCircle className="h-3 w-3" />
                     {validCount} válidos
                   </Badge>
                   {invalidCount > 0 && (
                     <Badge variant="destructive" className="gap-1">
                       <AlertCircle className="h-3 w-3" />
                       {invalidCount} inválidos
                     </Badge>
                   )}
                 </div>
 
                 <ScrollArea className="h-[300px] border rounded-lg">
                   <div className="p-2 space-y-1">
                     {parsedContacts.slice(0, 100).map((contact, index) => (
                       <div
                         key={index}
                         className={`flex items-center gap-3 p-2 rounded text-sm ${
                           contact.valid ? 'bg-muted/30' : 'bg-destructive/10'
                         }`}
                       >
                         <Users className="h-4 w-4 flex-shrink-0" />
                         <span className="flex-1 truncate font-medium">{contact.name}</span>
                         {contact.phone && (
                           <span className="flex items-center gap-1 text-muted-foreground">
                             <Phone className="h-3 w-3" />
                             {contact.phone}
                           </span>
                         )}
                         {contact.email && (
                           <span className="flex items-center gap-1 text-muted-foreground truncate max-w-[150px]">
                             <Mail className="h-3 w-3" />
                             {contact.email}
                           </span>
                         )}
                         {!contact.valid && (
                           <span className="text-destructive text-xs">{contact.error}</span>
                         )}
                       </div>
                     ))}
                     {parsedContacts.length > 100 && (
                       <p className="text-center text-sm text-muted-foreground py-2">
                         +{parsedContacts.length - 100} contatos não exibidos
                       </p>
                     )}
                   </div>
                 </ScrollArea>
               </>
             )}
 
             {importing && (
               <div className="space-y-2">
                 <div className="flex justify-between text-sm">
                   <span>Importando...</span>
                   <span>{progress}%</span>
                 </div>
                 <Progress value={progress} />
               </div>
             )}
           </TabsContent>
 
           <TabsContent value="sync" className="flex-1 overflow-auto space-y-4 mt-4">
             <Alert>
               <AlertCircle className="h-4 w-4" />
               <AlertDescription>
                 Sincronize contatos dos canais ativos. Serão importados contatos que já tiveram conversas.
               </AlertDescription>
             </Alert>
 
             <div className="grid gap-3 md:grid-cols-2">
               <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => syncFromChannel('whatsapp')}>
                 <CardHeader className="pb-2">
                   <CardTitle className="flex items-center gap-2 text-base">
                     <MessageSquare className="h-5 w-5 text-green-500" />
                     WhatsApp
                   </CardTitle>
                 </CardHeader>
                 <CardContent>
                   <CardDescription>Sincronizar contatos do WhatsApp</CardDescription>
                 </CardContent>
               </Card>
 
               <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => syncFromChannel('telegram')}>
                 <CardHeader className="pb-2">
                   <CardTitle className="flex items-center gap-2 text-base">
                     <MessageSquare className="h-5 w-5 text-blue-500" />
                     Telegram
                   </CardTitle>
                 </CardHeader>
                 <CardContent>
                   <CardDescription>Sincronizar contatos do Telegram</CardDescription>
                 </CardContent>
               </Card>
 
               <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => syncFromChannel('instagram')}>
                 <CardHeader className="pb-2">
                   <CardTitle className="flex items-center gap-2 text-base">
                     <MessageSquare className="h-5 w-5 text-pink-500" />
                     Instagram
                   </CardTitle>
                 </CardHeader>
                 <CardContent>
                   <CardDescription>Sincronizar contatos do Instagram</CardDescription>
                 </CardContent>
               </Card>
 
               <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => syncFromChannel('facebook')}>
                 <CardHeader className="pb-2">
                   <CardTitle className="flex items-center gap-2 text-base">
                     <MessageSquare className="h-5 w-5 text-blue-600" />
                     Facebook
                   </CardTitle>
                 </CardHeader>
                 <CardContent>
                   <CardDescription>Sincronizar contatos do Facebook</CardDescription>
                 </CardContent>
               </Card>
             </div>
 
             {syncing && (
               <div className="flex items-center justify-center py-4">
                 <Loader2 className="h-6 w-6 animate-spin mr-2" />
                 <span>Sincronizando...</span>
               </div>
             )}
           </TabsContent>
         </Tabs>
 
         <DialogFooter className="mt-4">
           <Button variant="outline" onClick={() => onOpenChange(false)}>
             Cancelar
           </Button>
           {activeTab === "file" && parsedContacts.length > 0 && (
             <Button onClick={importContacts} disabled={importing || validCount === 0}>
               {importing ? (
                 <>
                   <Loader2 className="h-4 w-4 animate-spin mr-2" />
                   Importando...
                 </>
               ) : (
                 <>
                   <Upload className="h-4 w-4 mr-2" />
                   Importar {validCount} contatos
                 </>
               )}
             </Button>
           )}
         </DialogFooter>
       </DialogContent>
     </Dialog>
   );
 }