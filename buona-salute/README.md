# Buona Salute

App pessoal de saúde: exames com os originais em PDF, laudos, remédios, vacinas, cirurgias, médicos, peso, pressão e exercícios.
O endereço mostra só a tela de login. **Os dados ficam no Supabase, nunca neste repositório.**

## Instalação (uma vez)

1. Abra o app e entre com a sua conta. Ele avisa que falta instalar o banco e mostra dois botões: **Copiar o comando** (o arquivo `supabase.sql`) e **Abrir o Supabase**. Cole no SQL Editor e toque em **Run**.
2. Volte ao app e entre em até 30 minutos. A primeira conta que entra vira a dona, e nenhuma outra entra depois. Rodar o arquivo de novo renova o prazo e não apaga nada.
3. Toque na foto, em **Conta e cópia de segurança** e em **Abrir arquivo do Claude ou cópia** para trazer os dados de uma cópia de segurança.

`config.js` tem só o endereço e a chave pública do projeto. Nunca ponha ali a chave secreta (`secret` ou `service_role`).

## Entrar

- **No computador**, senha digitada. O login vale para a aba aberta e acaba depois de 30 minutos sem uso.
- **No celular**, Face ID, oferecido depois da primeira entrada com senha. O login fica cifrado no aparelho, e a chave que decifra só existe depois do Face ID (WebAuthn com a extensão PRF; no iPhone, iOS 18 ou mais novo e Senhas do iCloud ligadas). Trava de novo depois de 5 minutos fora do app ou 15 sem toque.

## Contatos de emergência na tela de entrada

No celular, a tela de entrada mostra os contatos de emergência que têm telefone, para alguém ligar sem senha. No computador vem desligado; o botão fica no menu da foto, em **Conta e cópia de segurança**.
Eles ficam gravados só no aparelho onde a pessoa entrou: quem abre o endereço em outro lugar não vê nada. **Sair** apaga.

## Balança Lartec

Em **+ > Peso > Trazer peso e treinos do iPhone**, toque em **Criar código de ligação** e cole o código no programa da balança (Pythonista, versão 1.4 ou mais nova).
O código só acrescenta pesagens: não lê, não troca e não apaga nada. O banco guarda só o resumo dele, e **Desligar** o invalida na hora.

## Segurança

- Só a conta dona lê e grava, por regra do próprio banco (Row Level Security).
- A página só roda os scripts desta pasta, só fala com este Supabase e não abre dentro de outra página.
- Cópias de segurança têm dados de saúde: nunca suba para cá. O `.gitignore` da pasta recusa `.json`, `.csv` e `.pdf`.

## Atualizar

`python3 monta.py caminho/do/index.html` gera o `index.html` a partir da versão que roda no Claude.
