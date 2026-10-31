<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Support\SuperAdmin;
use Illuminate\Console\Command;
use InvalidArgumentException;

class CreateSuperAdmin extends Command
{
    protected $signature = 'omniflow:admin
        {email? : E-mail de login}
        {--name=Administrador : Nome exibido}
        {--password= : Senha (mínimo 8 caracteres). Sem ela, o comando pergunta}
        {--if-missing : Só cria se ainda não existir nenhum super administrador}
        {--check : Só confere: sai com 0 se já existe um super administrador e 1 se não}';

    protected $description = 'Cria o super administrador do OmniFlow (ou redefine a senha de um existente)';

    public function handle(): int
    {
        if ($this->option('check')) {
            return SuperAdmin::exists() ? self::SUCCESS : self::FAILURE;
        }
        if ($this->option('if-missing') && SuperAdmin::exists()) {
            $this->line('Já existe um super administrador.');

            return self::SUCCESS;
        }

        $email = $this->argument('email') ?: $this->ask('E-mail do super administrador');
        $password = $this->option('password') ?: $this->secret('Senha (mínimo 8 caracteres)');

        try {
            SuperAdmin::create((string) $email, (string) $password, (string) $this->option('name'));
        } catch (InvalidArgumentException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $this->info("Super administrador pronto: {$email}");

        return self::SUCCESS;
    }
}
