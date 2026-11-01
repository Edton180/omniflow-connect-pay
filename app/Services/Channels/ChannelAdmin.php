<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

/**
 * Funções de gestão que a API do canal oferece além de enviar mensagens:
 * contato (checar número, foto, bloquear), conversa (arquivar, fixar, silenciar),
 * etiquetas, grupos e perfil da conta conectada.
 *
 * Ações padronizadas (cada driver diz quais suporta em adminActions()):
 *  check_number{phone}            → {exists, phone, jid}
 *  contact_photo                  → {url}
 *  contact_info                   → {status, name, verified_name, business}
 *  block | unblock                → {ok}
 *  blocklist                      → {items: [phone]}
 *  archive | unarchive | pin | unpin | mute | unmute | mark_unread | clear_chat | delete_chat → {ok}
 *  labels                         → {items: [{id, name, color}]}
 *  label_add{label_id} | label_remove{label_id} → {ok}
 *  groups                         → {items: [{id, name, participants}]}
 *  group_info{group_id}           → {id, name, description, owner, participants: [{phone, admin}], invite_link}
 *  group_create{name, phones[]}   → {id}
 *  group_participants{group_id, op: add|remove|promote|demote, phones[]} → {ok}
 *  group_update{group_id, name?, description?, photo?} → {ok}
 *  group_invite{group_id, reset?} → {link}
 *  group_leave{group_id}          → {ok}
 *  profile                        → {name, status, photo, phone, business}
 *  profile_update{name?, status?, photo?} → {ok}
 *  forward{message_id, to_phone}  → {ok}
 *  pin_message{message_id, unpin?, duration?} → {ok}
 *
 * $contact é o contato da conversa (pode ser null nas ações da conta e de grupos).
 */
interface ChannelAdmin
{
    /** @return list<string> */
    public function adminActions(array $channel): array;

    public function admin(array $channel, string $action, array $args = [], ?array $contact = null): array;
}
