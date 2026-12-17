# Metodologia OSINT

Este sistema implementa a etapa de **coleta** de um processo de
inteligência de fontes abertas. Coletar sem método produz ruído e risco;
este documento fixa o método que o código pressupõe.

## Ciclo de inteligência

1. **Direção e planejamento** — antes de coletar, defina a pergunta que a
   coleta deve responder, quais fontes públicas podem respondê-la e com
   que frequência. Fonte sem pergunta associada não entra na configuração.
2. **Coleta** — execução dos coletores sobre as fontes configuradas, com
   as salvaguardas abaixo. É a etapa que este repositório automatiza.
3. **Processamento** — normalização, deduplicação e proveniência
   (automático, no pipeline). Tradução, extração de entidades e
   enriquecimento são etapas futuras, fora deste escopo.
4. **Análise** — interpretação humana (ou assistida) sobre os registros,
   sempre voltando à proveniência: quem publicou, quando, com que
   confiabilidade.
5. **Disseminação** — entrega do produto analítico a quem pediu, citando
   fonte e data de coleta de cada afirmação.
6. **Feedback** — a resposta de quem consome ajusta a direção: fontes que
   não respondem à pergunta saem; lacunas viram novas fontes ou perguntas.

## Avaliação de fonte e informação (escala Admiralty)

Cada fonte pode receber, na configuração, uma avaliação em dois eixos
independentes — nunca confunda os dois:

**Confiabilidade da fonte** (histórico de quem publica):
A totalmente confiável · B geralmente confiável · C razoavelmente
confiável · D geralmente não confiável · E não confiável · F não avaliável.

**Credibilidade da informação** (aquele item específico):
1 confirmada por outras fontes · 2 provavelmente verdadeira ·
3 possivelmente verdadeira · 4 duvidosa · 5 improvável · 6 não avaliável.

Exemplo: `reliability: { "source": "C", "information": 3 }` = fonte
razoavelmente confiável, item possivelmente verdadeiro. A avaliação é do
operador, registrada na configuração; o sistema apenas a transporta para
cada registro. Corroboração entre fontes independentes vale mais que
repetição da mesma origem.

## Proveniência e cadeia de custódia

Todo registro carrega fonte, URL, instante da coleta (UTC), hash SHA-256
do conteúdo e coletor com versão. Isso permite:

- verificar se o conteúdo mudou desde a coleta (recoletar e comparar hash);
- reproduzir a coleta (mesma fonte, mesmo coletor, mesma versão);
- auditar qualquer afirmação derivada até o registro original.

Registros são **acrescentados**, nunca editados: conteúdo alterado gera
registro novo. Apagar ou reescrever o JSONL quebra a cadeia de custódia.

## Limites legais e éticos

- **Só fontes públicas**: conteúdo acessível sem login, sem paywall e sem
  contornar qualquer barreira técnica. Se a fonte bloqueia automação
  (CAPTCHA, anti-bot, 401/403), a coleta para e a fonte sai do escopo —
  contornar o bloqueio está fora deste projeto.
- **Termos de uso e robots.txt**: respeitar ambos. `robots.txt` é o sinal
  técnico mínimo; os termos da fonte podem restringir mais (ex.: uso
  comercial, redistribuição). Na dúvida, não colete.
- **LGPD**: dado pessoal em fonte pública continua sendo dado pessoal.
  Não colete dados pessoais sensíveis; minimize dados pessoais em geral
  (só o necessário para a pergunta de inteligência), defina retenção e
  não use o acervo para perfilamento de pessoas. Este sistema não foi
  feito para vigiar indivíduos.
- **Direitos autorais**: o acervo é para análise interna; republicar
  conteúdo coletado exige licença ou base legal própria.
- **Carga sobre a fonte**: rate limiting por host e User-Agent
  identificável com contato são obrigatórios. Coleta que degrada o
  serviço alheio é abuso, mesmo de fonte pública.

## OPSEC básico do coletor

- User-Agent identificável e honesto (nome do sistema + contato). Não
  imitar navegador de usuário comum para se esconder — o coletor browser
  também se identifica.
- Chaves de API só em variáveis de ambiente; nunca no repositório, na
  configuração versionada ou nos registros coletados.
- O acervo coletado (`data/`) fica fora do Git: pode conter conteúdo de
  terceiros e revela os interesses de coleta.
- Colete de uma rede e conta que você pode associar ao projeto; não
  misture credenciais pessoais com as das fontes.
- Registre decisões de inclusão/exclusão de fontes (pergunta, avaliação
  Admiralty, termos verificados) junto à configuração — é o que torna a
  coleta defensável depois.
