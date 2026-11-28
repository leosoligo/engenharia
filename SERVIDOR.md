# Estakalc hospedado no seu computador (Funnel do Tailscale)

O Estakalc roda no seu computador e fica acessível de qualquer lugar por um endereço `https://…ts.net`. Os projetos (.json) são guardados numa pasta do seu computador (`dados/projetos`), então você abre e salva de qualquer dispositivo.

## Requisitos (uma vez)
1. **Node.js 18 ou superior** (https://nodejs.org).
2. **Tailscale** instalado e logado, com **HTTPS** e **Funnel** habilitados na sua tailnet (o mesmo que você já usa no outro projeto). Na primeira execução do comando de Funnel o Tailscale mostra um link para habilitar o que faltar.

## Iniciar
- **Windows:** dê dois cliques em `Iniciar-Estakalc-servidor.bat`. Na primeira vez ele pede uma **senha** (mínimo 6 caracteres) e a guarda em `dados\senha.txt`.
- **Linux/macOS:** `./iniciar-estakalc-servidor.sh`.

O script liga o Funnel na **porta 8443** (`tailscale funnel --bg --https=8443 8787`), para não ocupar a 443 de outros projetos; o endereço fica `https://<seu-computador>.<tailnet>.ts.net:8443`. O `tailscale funnel status` mostra o endereço exato. O navegador pede **usuário `estakalc`** e a senha.

Variáveis opcionais: `ESTAKALC_SENHA`, `ESTAKALC_USUARIO`, `ESTAKALC_PORTA` (padrão 8787), `ESTAKALC_FUNNEL_PORTA` (443, 8443 ou 10000), `ESTAKALC_DADOS` (pasta dos dados).

## Usar
No topo do programa aparece o botão **☁ Servidor**: salvar o projeto atual com um nome, abrir ou excluir projetos guardados. Cada gravação por cima de um projeto guarda a versão anterior em `dados/historico/<nome>/` (últimas 20). O botão só aparece quando a página é servida por este servidor; no GitHub Pages continua o "Salvar/Abrir projeto" por arquivo.

## Parar
Feche a janela e rode `Parar-Estakalc-servidor.bat` (ou `tailscale funnel --https=8443 off`). Isso desliga só o Funnel do Estakalc.

## Segurança (leia)
- O Funnel deixa o endereço **público na internet**: a única barreira é a senha. Use uma senha longa e única; o servidor só aceita acesso com usuário e senha, bloqueia por 1 minuto depois de 5 erros seguidos e escuta apenas em `127.0.0.1`.
- Os projetos contêm dados de obras de clientes: a pasta `dados/` está no `.gitignore` e **nunca deve ser versionada**. Faça backup dela.
- Para atualizar o programa: `git pull` e, se quiser a versão compilada nova, `npm run build` em `app/` (o servidor usa o mais recente entre `app/dist/index.html` e `Estakalc.html`).
