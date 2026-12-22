<!-- OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados. -->

# Reforma tributária: CBS e IBS no PDV

O OmniFlow mostra quanto de **CBS** e de **IBS** (os impostos novos da reforma
tributária do consumo, LC 214/2025) existe em cada venda e em cada ordem de
serviço ou orçamento. A conta é feita pela **Calculadora de Tributos oficial da
Receita Federal**, que roda junto do sistema.

Na tela é uma **estimativa** para o lojista e para o cliente. Na **nota pela
Focus NFe** (NFC-e e NF-e), os mesmos valores vão no grupo de CBS/IBS de cada
item e nos totais da nota (ver "Na nota fiscal" abaixo). Nada disto trava uma
venda: sem calculadora, sem regime ou sem classificação, a tela só explica o que
falta e a nota sai sem o grupo, como antes.

## A calculadora

- Código: [ReceitaFederal/calculadora-rtc-regime-regular](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular),
  licença MIT (ver `THIRD-PARTY-NOTICES.md`).
- Imagem: `infra/calculadora-rtc/Dockerfile`. Baixa a versão marcada em
  `RTC_REF` (padrão `1.7.3`), gera o banco com as tabelas oficiais e roda a API
  no perfil *offline*: depois de construída, não precisa de internet.
- Serviço `calculadora-rtc` no `docker-compose.yml`, só na rede interna, no
  perfil **`fiscal`**. Usa cerca de 600 MB de memória (limite em `RTC_MEM_LIMIT`,
  padrão 1 GB).

### Ligar

No `.env` do OmniFlow, acrescente `fiscal` em `COMPOSE_PROFILES`
(por exemplo `COMPOSE_PROFILES=https,fiscal`) e rode:

```bash
docker compose up -d --build calculadora-rtc
```

O Laravel encontra a calculadora em `http://calculadora-rtc:8080/api`
(`RTC_CALCULADORA_URL`). Numa instalação sem Docker, rode a calculadora como
diz o README dela (Java 25) e aponte `RTC_CALCULADORA_URL` para ela, por exemplo
`http://127.0.0.1:8080/api`. Vazio = sem estimativa.

### Atualizar

Quando a Receita publicar versão nova (tabelas e regras mudam), troque a tag:

```bash
RTC_REF=<nova tag> docker compose --profile fiscal build calculadora-rtc
RTC_REF=<nova tag> docker compose up -d calculadora-rtc
```

Grave `RTC_REF` no `.env` para a troca valer nas próximas subidas. A tela
Configurações › Fiscal mostra a versão e as tabelas em uso.

## O que a empresa configura (Configurações › Fiscal)

| Campo | Para quê |
| --- | --- |
| **Regime tributário** | Simples Nacional e MEI pagam CBS/IBS dentro do DAS: para eles a estimativa não aparece. Lucro Presumido, Lucro Real e Simples que recolhe CBS/IBS por fora usam a calculadora do regime regular. |
| **Código IBGE do município** | Local da operação (7 números). Junto com o estado (UF) do endereço da empresa. |
| **Classificação tributária padrão** | cClassTrib usada nos produtos que não têm uma própria. |
| **Alíquotas a partir de 2027** | CBS, IBS estadual e IBS municipal, em %. Em 2026 a calculadora usa as alíquotas de teste oficiais (CBS 0,9% e IBS 0,1%) e ignora estes campos; a partir de 2027 ela exige as alíquotas. |

## O que o produto precisa (Produtos › Fiscal)

- **Classificação tributária (cClassTrib)**, 6 números, com busca nas tabelas
  oficiais por código ou texto (sem acento funciona: "saude", "alimentacao").
  O **CST** de CBS/IBS são os 3 primeiros números.
- **NCM** para mercadoria (já existia) ou **NBS** para serviço (9 números, com
  busca na tabela oficial).

## Onde aparece

- **PDV / ordem de serviço**: abaixo do total, "Impostos da reforma
  (estimativa)" com CBS e IBS. Clicando, abre item por item, com o motivo de
  cada item que ficou de fora (sem classificação, NCM não vinculada à
  classificação etc.).
- **Venda finalizada**: a mesma estimativa, já com os itens gravados.

## Na nota fiscal (Focus NFe e SEFAZ direto)

Ao emitir a NFC-e ou a NF-e, o sistema calcula de novo cada item na calculadora
e manda na nota (para a Focus NFe, ou no XML do SEFAZ direto, grupo IBSCBS), em cada item: situação tributária e classificação de
CBS/IBS, base de cálculo, alíquota e valor da CBS, do IBS estadual e do IBS
municipal e o total do IBS. Na raiz vão a base e os totais de CBS e IBS.

- Só no regime regular. Simples Nacional e MEI ficam de fora (CBS/IBS no DAS).
- Tudo ou nada: se algum item ficar sem cálculo (sem classificação ou com erro),
  a nota inteira sai sem o grupo, para os totais não ficarem errados. A tela do
  PDV já avisa qual item é.
- Vão as classificações de CST 000 (tributação integral) e 200 (alíquota
  reduzida). Na 200 vai também o grupo de redução: percentual e alíquota efetiva
  de CBS, IBS estadual e IBS municipal. A alíquota de cada imposto é a cheia.
  Outros CST (diferimento, monofásico etc.) ainda deixam a nota sem o grupo.
- Se a calculadora estiver fora do ar, a nota sai sem o grupo. A venda e a nota
  nunca travam por causa disso.
- A Focus não calcula esses valores: quem calcula é a calculadora da Receita.
- A Webmania ainda não recebe o grupo.

Código: `FiscalService::ibsCbs()` e `FocusNfeDriver::payload()`. Testes em
`tests/Feature/Pdv/PdvTest.php` (`test_nfce_leva_cbs_e_ibs_...`).

## Como a conta é montada

- Base de cada item = quantidade × preço − desconto do item − a parte dele no
  desconto geral da venda (rateio proporcional).
- Os itens vão para `POST /calculadora/observabilidade/regime-geral`, que
  calcula item por item e diz o erro de cada um sem derrubar os outros.
- A busca de classificações e de NBS usa os dados abertos da calculadora e fica
  em cache por 12 horas; a situação da calculadora, por 1 minuto.

Código: `app/Services/Fiscal/Rtc`, função `fiscal-rtc` (ações `status`,
`classifications`, `nbs`, `estimate`), telas em `src/components/fiscal`.
Testes: `tests/Feature/Pdv/ReformaTributariaTest.php`.

## Ainda não entrou

- **Calculadora do Simples Nacional** (simulador "vale a pena recolher CBS/IBS
  por fora?"): próxima etapa.
- **Conferir o grupo IBS/CBS do XML antes de emitir** a nota.
- **Imposto aproximado impresso no cupom** a partir desta estimativa.
- **Gerador de DANFSE** da Receita: a Webmania já devolve o PDF da NFS-e.
