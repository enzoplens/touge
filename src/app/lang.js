// Idioma do jogo. Português ou inglês, pelo navegador, pelo link (?lang=en) ou pelo botão do menu.
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lang');
let saved = null; try { saved = localStorage.getItem('touge.idioma'); } catch { /* sem armazenamento */ }
const pick = [asked, saved].find((v) => v === 'pt' || v === 'en');
export const lang = pick ?? (typeof navigator === 'undefined' || /^pt/i.test(navigator.language || 'pt') ? 'pt' : 'en');
export const L = (pt, en) => (lang === 'en' ? en : pt);
export const locale = L('pt-BR', 'en-US');
export function switchLang() {
  try { localStorage.setItem('touge.idioma', lang === 'en' ? 'pt' : 'en'); } catch { /* vale só pelo link */ }
  const u = new URL(location.href); u.searchParams.set('lang', lang === 'en' ? 'pt' : 'en'); location.replace(u);
}

const SENSOR = {
  r0: ['Wall 75° to the left', '75° L'], r1: ['Wall 40° to the left', '40° L'], r2: ['Wall 15° to the left', '15° L'], r3: ['Wall ahead', 'ahead'], r4: ['Wall 15° to the right', '15° R'], r5: ['Wall 40° to the right', '40° R'], r6: ['Wall 75° to the right', '75° R'],
  n0: ['Corner in 8 m', 'corner 8 m'], n1: ['Corner in 20 m', 'corner 20 m'], n2: ['Corner in 38 m', 'corner 38 m'], n3: ['Corner in 62 m', 'corner 62 m'], n4: ['Corner in 95 m', 'corner 95 m'],
  v: ['Speed', 'speed'], b: ['Drift angle', 'drift'], r: ['Rotation of the car', 'rotation'], s: ['Steering position', 'steering'], w: ['Rear wheelspin', 'wheelspin'],
};
export const sensorName = (s) => L(s.name, SENSOR[s.id][0]);
export const sensorShort = (s) => L(s.short, SENSOR[s.id][1]);
const OUT = { steer: 'Steering', throttle: 'Throttle', brake: 'Brake', handbrake: 'Handbrake' };
export const outputName = (o) => L(o.name, OUT[o.id]);
const PLACE = { 'Mirante': 'The Lookout', 'Descida do Cedro': 'Cedar Descent', 'Grampo da Lanterna': 'Lantern Hairpin', 'Grampo do Poço': 'Well Hairpin', 'Vento Leste': 'East Wind', 'Ferradura Longa': 'Long Horseshoe', 'Reta do Silêncio': 'Silent Straight', 'Três Degraus': 'Three Steps', 'Costura': 'The Stitching', 'Reta da Neblina': 'Fog Straight', 'Última Lanterna': 'Last Lantern', 'Portão do Vale': 'Valley Gate' };
export const placeName = (p) => L(p, PLACE[p] ?? p);
const LEVEL = { 'Primeira noite': 'First night', 'Já conhece freio': 'Discovered brakes', 'Pega o ritmo': 'Finding the rhythm', 'Dona da serra': 'Owns the mountain' };
export const levelName = (n) => L(n, LEVEL[n] ?? n);
const CAR = { fih: 'Tall, roomy city hatch. Does the groceries, then the mountain.', kumo: 'An 80s wedge with pop-up headlights.', tanuki: 'Short, tall, square hatch with round headlights.', raijin: 'Muscular 90s coupe, long hood and high wing.', hayate: 'Very low, engine in the middle, cabin pushed forward.', hako: 'A little delivery truck. Nobody expects to lose to it.' };
export const carText = (id, pt) => L(pt, CAR[id]);
const PAINTS = { prata: 'Silver', preto: 'Black', perola: 'Pearl and violet', grafite: 'Graphite and teal', magenta: 'Magenta', cobalto: 'Cobalt blue', mata: 'Forest green', neve: 'White and black' };
export const paintName = (c) => L(c.name, PAINTS[c.id]);

// Textos fixos da página, na ordem em que aparecem.
const PAGE = {
  'Próximo': 'Next', 'Fechar': 'Close', 'Menu': 'Menu', 'Largada': 'Restart', 'Câmera': 'Camera', 'Cérebro': 'Brain', 'Música': 'Music', 'Som': 'Sound', 'mão': 'hand', 'freio': 'brake', 'gás': 'gas',
  'Uma rede neural de 356 números aprendeu sozinha a descer a serra. Aqui você vê o que ela enxerga, por que decide e tenta ganhar dela.': 'A neural network made of 356 numbers taught itself to race down a mountain. See what it sees, why it decides, and try to beat it.',
  'Por dentro do cérebro': 'Inside the brain', 'A rede dirigindo ao vivo, com o motivo de cada decisão': 'The network driving live, with the reason for every decision', 'Correr contra ela': 'Race against it', 'Rivais tirados de gerações diferentes do treino': 'Rivals taken from different training generations', 'Assistir': 'Watch', 'As IAs disputam a serra e você escolhe quem seguir': 'The AIs race each other, you pick who to follow', 'Garagem': 'Garage', 'Seis carros, oito pinturas': 'Six cars, eight paint jobs', 'Da batida ao drift': 'From crash to drift', 'Várias gerações largando juntas': 'Several generations on the same start line', 'Treinar a minha': 'Train my own', 'A evolução acontece agora, no seu navegador': 'Evolution happens now, in your browser', 'Contra o relógio': 'Time trial', 'Você e o fantasma da sua melhor volta': 'You and the ghost of your best run', 'Como funciona': 'How it works', 'O método, os números e onde ela falha': 'The method, the numbers and where it fails',
  'O que a rede está pensando': 'What the network is thinking', 'Me explica em 1 minuto': 'Explain it in 1 minute', 'Geração': 'Generation', 'Estrada': 'Road', 'positivo': 'positive', 'negativo': 'negative', 'desligado': 'switched off', 'Linha grossa: sinal forte passando agora. Toque numa peça.': 'Thick line: strong signal right now. Tap any part.', 'Pausar': 'Pause', 'Câmera lenta': 'Slow motion', 'agora': 'now', 'Por que ela fez isso': 'Why it did that', 'E se eu desligar uma peça?': 'What if I switch a part off?',
  'Escolha um sensor ou neurônio no desenho e desligue. Na pista, a linha verde é o caminho que ela faria inteira; a vermelha, sem a peça.': 'Pick a sensor or neuron in the drawing and switch it off. On the road, the green line is where the full network would go; the red one, without that part.', 'Testar todas, uma por uma': 'Test every part, one by one',
  'Gerações na mesma largada': 'Generations on the same start line', 'Todas têm o mesmo carro e os mesmos sensores. Só mudam os 356 números da rede.': 'Same car, same sensors. Only the 356 numbers in the network change.', 'Geração em destaque': 'Highlighted generation', 'Largar de novo': 'Start again', 'Abrir o cérebro dela': 'Open its brain', 'Os 356 números desta geração': 'The 356 numbers of this generation', 'Cada linha é um neurônio, cada coluna uma entrada dele. Arraste a geração e veja o padrão se formar a partir do ruído.': 'Each row is a neuron, each column one of its inputs. Drag the generation and watch a pattern emerge from noise.',
  'Treine uma do zero': 'Train one from scratch', 'Mesmo código do treino oficial, rodando em segundo plano no seu aparelho. A cada geração nascem': 'The same code as the official training, running in the background on your device. Every generation spawns', 'mutantes, todos correm as mesmas estradas e a rede-mãe anda na direção de quem foi melhor.': 'mutants. They all drive the same roads, and the parent network moves towards whoever did best.', 'Prêmio por andar de lado': 'Reward for going sideways', 'Tamanho das mutações': 'Mutation size', 'Semente': 'Seed', 'Começar': 'Start', 'Do zero': 'From scratch', 'Ver o cérebro': 'See the brain', 'Subindo a serra': 'Driving up the mountain',
};
const LABEL = { 'Rede neural ao vivo': 'Live neural network', 'Voltar no tempo': 'Go back in time', 'Curva de treino': 'Training curve', 'Curva do seu treino': 'Your training curve' };
export function translatePage() {
  document.documentElement.lang = locale; if (lang !== 'en') return;
  document.title = 'Touge: race an AI you can watch think';
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const n of nodes) { const k = n.data.trim(); if (PAGE[k] !== undefined) n.data = n.data.replace(k, PAGE[k]); }
  for (const e of document.querySelectorAll('[aria-label]')) { const v = LABEL[e.getAttribute('aria-label')]; if (v) e.setAttribute('aria-label', v); }
}
