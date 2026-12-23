# Touge

Descida de serra à noite, em 3D no navegador, contra uma rede neural que aprende a dirigir e a derrapar sozinha.

Projeto em construção. Etapa atual: carro e primeiras curvas.

## Rodar

    npm start      abre em http://localhost:4180
    npm test       testes da física

Não há etapa de compilação nem dependências para instalar. A biblioteca Three.js (licença MIT) está em `vendor/`.

## Controles

| Ação | Teclado | Controle |
| --- | --- | --- |
| Volante | setas ou A e D | analógico esquerdo |
| Acelerar, frear | cima e baixo, ou W e S | gatilhos |
| Freio de mão | espaço | A ou RB |
| Largada, câmera, ajustes, som | R, C, T, M | B, Y |

## Física

`src/sim/` não depende do navegador e será usada sem mudança pelo jogo e pelo treino: passo fixo de 1/120 s e trigonometria própria, para a mesma sequência de comandos dar sempre a mesma volta.

O carro é um modelo de bicicleta com pneus que saturam, escorregamento combinado, transferência de peso e rodas que travam e patinam. Há três simplificações a favor da jogabilidade, iguais para o jogador e para a IA: a direção se alinha em parte com o movimento (contra-esterço automático), a guinada é amortecida, e um pneu patinando conserva mais força lateral que um pneu real.
