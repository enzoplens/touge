# Touge

Corrida de descida de serra, à noite e no navegador, contra uma rede neural que aprendeu a dirigir e a derrapar sozinha. O jogo mostra o que ela enxerga, por que tomou cada decisão e o que muda quando se desliga uma parte dela.

![A rede entrando de lado num grampo, com os sensores na pista](docs/cerebro.jpg)

## Rodar

    npm start      # abre em http://localhost:4180
    npm test       # física, rede, explicações e reprodução do treino

Não há instalação nem etapa de compilação. É um site estático: basta servir a pasta, por exemplo no GitHub Pages. Requer Node 22 ou mais novo só para os testes e o treino.

## O que tem no jogo

- **Por dentro do cérebro.** A rede dirigindo ao vivo: sensores desenhados no asfalto, ativação de cada neurônio, conexões por onde passa mais sinal e a lista do que pesou em cada comando. Dá para pausar, voltar no tempo e continuar dali. Desligar uma peça mostra na pista o caminho com e sem ela, e simula a volta inteira na hora.
- **Correr contra ela.** Quatro níveis são gerações diferentes do mesmo treino, e a Lenda da Serra treinou só para baixar o tempo. Ninguém ganha motor ou aderência extra.
- **Da batida ao drift.** Várias gerações largando juntas, com a curva de treino e os 356 pesos.
- **Treinar a minha.** A mesma evolução, rodando no navegador em segundo plano. A rede treinada vira rival na corrida.
- **Contra o relógio.** O fantasma guarda os comandos da melhor volta e passa de novo pela física.

| Ação | Teclado | Controle | Toque |
| --- | --- | --- | --- |
| Volante | setas ou A e D | analógico esquerdo | arrastar à esquerda |
| Acelerar e frear | cima e baixo, ou W e S | gatilhos | pedais |
| Freio de mão | espaço | A ou RB | mão |
| Largada, câmera, cérebro | R, C, B | B, Y | botões |
| Música, som, menu | N, M, Esc | | botões |

## Como a rede funciona

    17 sensores  ->  16 neurônios (tanh)  ->  4 comandos       356 pesos, 30 decisões por segundo

Os sensores são sete distâncias até o guard-rail (até 60 m), a curvatura da estrada a 8, 20, 38, 62 e 95 m, a velocidade, o ângulo da deriva, o giro, a posição do volante e a patinagem. Ela não recebe mapa, posição, linha ideal, velocidade recomendada nem exemplo de ninguém dirigindo.

### Treino

O método é uma [estratégia evolutiva](https://arxiv.org/abs/1703.03864) com amostragem espelhada, notas trocadas por posição no ranking e Adam. Foi escolhido porque o freio de mão liga e desliga e as batidas são bruscas, o que atrapalha métodos que dependem de derivadas; porque é simples de repetir com exatidão; e porque cada geração deixa um retrato limpo para mostrar.

A nota de uma corrida é a distância até acabar o tempo ou até a primeira batida, mais um prêmio por metro feito de lado dentro de curva. **O prêmio por deriva é uma escolha de projeto.** Sem ele, o drift quase não aparece, como mostra a comparação abaixo. O que a rede descobriu foi como fazer.

Treino, escolha e prova usam estradas diferentes:

| Uso | Estradas |
| --- | --- |
| Treino | 240 sorteadas |
| Escolha da geração final | 8 outras |
| Resultados | mais 16, e a serra do jogo |

### Resultados

<!-- resultados -->

O piloto de regras lê o mapa inteiro, metro a metro, e calcula a velocidade de cada curva. As outras linhas treinaram com o mesmo código. A busca aleatória gasta o mesmo número de corridas, mas sorteia redes sem aprender com as anteriores.

### A Lenda da Serra

A rival mais rápida é um caso à parte e não entra na tabela. Ela parte da rede final, perde o prêmio por deriva e treina na própria serra, com a nota virando tempo de volta. Depois, dez famílias nascidas dela disputam um torneio: a cada rodada as quatro piores saem e entram três descendentes das melhores e uma média das três primeiras. O carro é igual ao do jogador; a vantagem é ter decorado a pista. O tempo dela não mede generalização, e nada garante que seja a volta ideal.

### Explicações

A influência de cada sensor usa [gradientes integrados](https://arxiv.org/abs/1703.01365), partindo da situação média da rede. As parcelas somam a diferença entre o comando médio e o atual, e um teste confere isso. Desligar uma peça a prende no valor médio e refaz a volta com a física completa.

### Reproduzir

    npm run train         # treino principal, comparações e exportação
    npm run train:main    # só o treino principal

Física com passo fixo de 1/120 s, trigonometria escrita só com operações que o IEEE 754 define bit a bit e sorteios com semente. O resultado não depende de quantos núcleos trabalham. `npm test` refaz as primeiras gerações e compara os pesos bit a bit, e refaz a volta da rede final na serra. Pesos, sementes, curvas e pontos intermediários ficam em `train/runs/`.

## Física

O jogo e o treino importam o mesmo arquivo, `src/sim/car.js`. É um modelo de bicicleta com pneus que saturam, aderência dividida entre curva, freio e tração, transferência de peso, rodas que travam e patinam, câmbio automático e freio de mão.

Três simplificações favorecem a jogabilidade e valem igual para o jogador e para a rede: a direção se alinha em parte com o movimento, a guinada é amortecida e um pneu patinando guarda mais força lateral que um real.

## Limitações

- A rede não tem memória nem vê o outro carro. Por isso não há contato na corrida.
- Ela só conhece esta largura de pista, este carro e esta aderência.
- As notas de curva enxergam 95 m, inclusive atrás de um grampo. É uma vantagem sobre quem só vê o que o farol alcança; o mapa no canto da tela compensa em parte.
- Os níveis mais fáceis são gerações novas, então erram de um jeito estranho, não como um iniciante humano.
- Trocar de navegador não muda a física, mas o desenho depende de WebGL 2.

## Organização

    src/sim/     física, pista e sorteio, sem nada de navegador
    src/ai/      sensores, rede, evolução e explicações
    src/view/    cenário, carro, efeitos e som, todos gerados em código
    src/app/     telas
    train/       treino em Node, provas e exportação
    test/        testes

Three.js (MIT) está em `vendor/`. As fontes Barlow e Dela Gothic One (SIL OFL) estão em `assets/fonts/`.
