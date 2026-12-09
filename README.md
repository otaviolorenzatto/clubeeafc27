# AI CREDO FC · Pro Clubs

Página do elenco do **AI CREDO FC** (EA FC 27 Pro Clubs): notas, evolução de cada jogador,
histórico completo de partidas (com os adversários) e confrontos.

- `coletor/coletar.py`: busca **todos** os endpoints da EA (clube, estatísticas gerais,
  leaderboards, membros na temporada e na carreira, playoffs, partidas de liga/playoff/amistoso)
  e salva em `docs/data/`. Partidas nunca são apagadas.
- `docs/`: o site (HTML + JS, sem build) publicado pelo GitHub Pages.
- `agendar.ps1`: cria a tarefa do Windows que roda o coletor a cada hora.

> A EA bloqueia servidores em nuvem (o GitHub Actions recebeu 403). Por isso o coletor
> roda no PC de casa, que fica ligado nos dias de jogo.

## Passo a passo

### 1. Criar o repositório no GitHub
1. Crie um repositório novo chamado `ai-credo-fc`, **sem** README.
   - Público: o GitHub Pages funciona de graça.
   - Privado: o Pages exige GitHub Pro, que é gratuito pelo [GitHub Student Developer Pack](https://education.github.com/pack).
2. Na pasta deste projeto:
   ```bash
   git init -b main
   git add .
   git commit -m "site do AI CREDO FC"
   git remote add origin https://github.com/SEU_USUARIO/ai-credo-fc.git
   git push -u origin main
   ```

### 2. Ligar o GitHub Pages
Em **Settings → Pages**, no campo **Source**, escolha *Deploy from a branch*. Selecione a branch `main` e a pasta `/docs`, depois clique em **Save**.
Em 1 a 2 minutos o site estará em `https://SEU_USUARIO.github.io/ai-credo-fc/`.

### 3. Preparar o PC de jogo (uma vez só)
1. Instale o [Python 3.12+](https://www.python.org/downloads/) e marque **"Add python.exe to PATH"** na instalação.
2. Instale o [Git for Windows](https://git-scm.com/download/win), mantendo as opções padrão.
3. Abra o **PowerShell** e rode:
   ```powershell
   cd $HOME\Documents
   git clone https://github.com/SEU_USUARIO/ai-credo-fc.git
   cd ai-credo-fc
   pip install -r coletor\requirements.txt
   git config user.name "Seu Nome"
   git config user.email "seu@email.com"
   python coletor\coletar.py
   ```
   Na primeira vez, o Git abre uma janela para entrar no GitHub. Faça o login; a senha fica salva.
   O esperado é aparecer `partidas novas: N` e `Publicado.`

### 4. Agendar a coleta a cada hora
Ainda na pasta do projeto:
```powershell
powershell -ExecutionPolicy Bypass -File agendar.ps1
```
Pronto. A tarefa roda escondida (sem abrir janela) a cada hora enquanto você estiver logado.
Para conferir, abra **Agendador de Tarefas → "AI CREDO FC - Coletor"** ou veja o arquivo `coletor\coletor.log`.

Para remover: `Unregister-ScheduledTask -TaskName "AI CREDO FC - Coletor"`

## Fotos da torcida no fundo
O fundo mostra fotos em preto e branco e desfocadas, que trocam a cada 12 s. Para usar as suas:
1. Coloque as imagens em `docs/img/torcida/`. Prefira JPG em paisagem com até ~500 KB cada, já que ficam desfocadas e não precisam de alta resolução.
2. Liste os nomes em `docs/img/torcida/fotos.json`, por exemplo `["1.jpg", "2.jpg", "3.jpg"]`.
3. Faça commit e push.

Sem fotos listadas, o site desenha uma arquibancada genérica. Use fotos suas ou que você tenha permissão de usar.

## Ver o site localmente
```bash
cd docs
python -m http.server
```
Depois abra http://localhost:8000. Abrir o `index.html` direto do disco não funciona, porque o navegador bloqueia a leitura dos JSONs.

## Limites da API da EA
- Ela mostra só as **últimas 10 partidas de cada tipo**. Por isso o coletor precisa rodar
  pelo menos a cada ~10 jogos. A cada hora, com o PC ligado nos dias de jogo, isso está garantido.
- Os jogos de antes do coletor existir não dão para recuperar. Os totais oficiais da temporada
  e da carreira (que incluem esses jogos) aparecem em **Elenco → Temporada (EA) / Carreira (EA)**.
- A API é não oficial e pode mudar sem aviso. Se o coletor começar a dar erro, veja o log e
  atualize a biblioteca com `pip install -U fc-clubs-api`.

## Testes
```bash
pip install pytest
python -m pytest tests
```
