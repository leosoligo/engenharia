# Estakalc hospedado no seu computador (Funnel do Tailscale)

O Estakalc roda no seu computador e fica acessível de qualquer lugar, **mesmo por quem não usa Tailscale**, em `https://<seu-computador>.<tailnet>.ts.net/estakalc/` (por exemplo `https://desktop.tail8a116e.ts.net/estakalc/`), com uma página de login como a do outro projeto. Os projetos (.json) ficam numa pasta do seu computador (`dados/projetos`): você abre e salva de qualquer dispositivo.

## Requisitos (uma vez)
1. **Node.js 18 ou superior** (https://nodejs.org).
2. **Tailscale** logado, com HTTPS e Funnel habilitados (o mesmo que o outro projeto já usa).

## Iniciar
- **Windows:** dois cliques em `Iniciar-Estakalc-servidor.bat`. Na primeira vez pede a senha do usuário `estakalc` (mínimo 8 caracteres) e a guarda em `dados\senha.txt`.
- **Linux/macOS:** `./iniciar-estakalc-servidor.sh`.

O script publica **só o caminho `/estakalc`** (`tailscale funnel --bg --set-path /estakalc 8787`), sem tocar no que já está publicado (por exemplo o `/` do outro projeto). Confira com `tailscale funnel status`. Se o Tailscale não remover o prefixo `/estakalc` ao repassar a requisição, o servidor funciona do mesmo jeito (aceita com e sem o prefixo).

## Iniciar sempre com o Windows
Dê dois cliques em **`Instalar-Servico-Estakalc.bat`** (ele pede permissão de administrador). Isso registra a tarefa **"Estakalc Servidor"** no Agendador de Tarefas:
- inicia **ao ligar o computador**, antes de qualquer login (conta SYSTEM), publica o caminho no Funnel (tentando de novo até o Tailscale ficar pronto) e **reinicia sozinha** se o servidor cair;
- o log fica em `dados\servidor.log`;
- se o Node.js foi instalado só para o seu usuário, use `Instalar-Servico-Estakalc.bat usuario` (inicia quando você entra no Windows);
- a pasta `dados` passa a ser acessível só por SYSTEM, administradores e você.

Para ver ou parar: Agendador de Tarefas > "Estakalc Servidor". Para remover: **`Remover-Servico-Estakalc.bat`** (mantém os dados). Com o serviço instalado, não rode também `Iniciar-Estakalc-servidor.bat` (a porta já está em uso). Depois de um `git pull`, reinicie a tarefa (ou reinicie o computador) para usar a versão nova.

## Usuários
- Sem `dados/usuarios.json`, vale o usuário único `estakalc` com a senha definida no primeiro uso (ou em `ESTAKALC_SENHA`).
- Para dar acesso a outras pessoas, cada uma com a própria senha: `node server/estakalc-server.mjs usuario adicionar maria` (pede a senha, mínimo 8 caracteres). Também: `usuario listar` e `usuario remover maria`. Quando existe `usuarios.json`, só esses usuários entram. Todos os usuários veem os mesmos projetos.
- A sessão dura 30 dias neste navegador; o botão **Sair** do programa a encerra.

## Usar
No topo do programa aparece **☁ Servidor** (salvar o projeto atual com um nome, abrir ou excluir projetos guardados). Cada gravação por cima guarda a versão anterior em `dados/historico/<nome>/` (últimas 20). O botão só aparece quando a página vem deste servidor; no GitHub Pages continua o "Salvar/Abrir projeto" por arquivo.

## Parar
Feche a janela e rode `Parar-Estakalc-servidor.bat` (ou `tailscale funnel --https=443 --set-path /estakalc off`). Só o caminho do Estakalc é desligado.

## Variáveis opcionais
`ESTAKALC_PORTA` (8787), `ESTAKALC_CAMINHO` (`/estakalc`; vazio = raiz, só se o Funnel for dedicado ao Estakalc), `ESTAKALC_DADOS` (pasta dos dados), `ESTAKALC_SEGURO=1` (cookie só por HTTPS; os scripts ligam quando há Tailscale).

## Segurança (leia)
- O Funnel deixa o endereço **público na internet**: a barreira é o login. Use senhas longas e únicas. O servidor bloqueia por 1 minuto depois de 5 erros seguidos (por origem), usa sessão em cookie assinado (HttpOnly, SameSite, Secure quando HTTPS), escuta só em `127.0.0.1`, e só aceita gravar/excluir com o cabeçalho do próprio programa.
- Os dois programas ficam na **mesma origem** (mesmo endereço `.ts.net`): uma falha de segurança em um poderia afetar o outro. Se isso preocupar, publique o Estakalc em outra porta do Funnel (8443) com `ESTAKALC_CAMINHO=` vazio e ajuste o script.
- Os projetos contêm dados de obras de clientes: `dados/` está no `.gitignore` e **nunca deve ser versionada**. Faça backup dela.
- Atualizar: `git pull` (o servidor usa o mais recente entre `app/dist/index.html` e `Estakalc.html`).
