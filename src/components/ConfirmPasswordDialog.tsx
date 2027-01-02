/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Confirmação com a senha de quem está logado, para ações que trocam o código ou os segredos do servidor.
 */
import { useState, type FormEvent } from "react";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type PasswordAsk = { title: string; description: string; action: string; run: (password: string) => void };

export function ConfirmPasswordDialog({ ask, onClose }: { ask: PasswordAsk | null; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const close = () => { setPassword(""); onClose(); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const typed = password;
    close();
    ask?.run(typed);
  };

  return (
    <AlertDialog open={!!ask} onOpenChange={(open) => { if (!open) close(); }}>
      <AlertDialogContent>
        <form onSubmit={submit} className="space-y-4">
          <AlertDialogHeader>
            <AlertDialogTitle>{ask?.title}</AlertDialogTitle>
            <AlertDialogDescription>{ask?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="confirm-password">Sua senha</Label>
            <Input id="confirm-password" type="password" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Cancelar</AlertDialogCancel>
            <Button type="submit" disabled={!password}>{ask?.action}</Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
