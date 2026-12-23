# Touge

**[Play it in your browser](https://enzoplens.github.io/touge/)** · [Leia em português](README.pt-BR.md)

> [!IMPORTANT]
> **Hardware acceleration must be on in your browser.** It is on by default in Chrome, Edge, Brave, Firefox and Safari. If the game is slow or blurry, open the browser settings, search for "acceleration", turn it on and restart the browser. On laptops with two graphics cards, also choose High performance for the browser in Windows Settings > System > Display > Graphics.

A night-time downhill race against a neural network that taught itself to drive and to drift. The game shows what the network sees, why it made each decision, and what changes when you switch part of it off.

![Drifting through a hairpin](docs/capa.jpg)

![The network taking a hairpin sideways, with its sensors drawn on the road](docs/brain.jpg)

## Run it locally

    npm start      # opens at http://localhost:4180
    npm test       # physics, network, explanations, scenery and training reproduction

There is nothing to install and no build step. It is a static site. Node 22 or newer is only needed for the tests and the training.

## What is in the game

- **Inside the brain.** The network driving live: sensors on the road, every neuron's activation, the connections carrying the most signal, and what weighed on each command. Pause, go back in time and resume from there. Switch a part off and the road shows the path with and without it, while a full run is simulated on the spot.
- **Race against it.** Four rivals are different generations of the same training. The fifth, the Mountain Legend, trained only to go faster. Nobody gets extra power or grip.
- **From crash to drift.** Several generations on the same start line, with the learning curve and all 356 weights.
- **Train my own.** The same evolution running in your browser. The trained network becomes a rival.
- **Watch, Garage and Time trial.** AIs racing each other, six original cars that only change the looks, and a ghost that replays your recorded inputs through the physics.

The game is available in English and Portuguese.

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Steer | arrows or A and D | left stick | drag on the left |
| Throttle and brake | up and down, or W and S | triggers | pedals |
| Handbrake | space | A or RB | hand |
| Restart, camera, brain | R, C, B | B, Y | buttons |
| Music, sound, menu | N, M, Esc | | buttons |

## How the network works

    17 sensors  ->  16 neurons (tanh)  ->  4 commands       356 weights, 30 decisions per second

The sensors are seven distances to the guardrail (up to 60 m), the curvature of the road 8, 20, 38, 62 and 95 m ahead, speed, drift angle, rotation, steering position and wheelspin. It gets no map, position, ideal line, recommended speed or example of anyone driving.

### Training

The method is an [evolution strategy](https://arxiv.org/abs/1703.03864) with mirrored sampling, rank-based scores and Adam. I chose it because the handbrake is on or off and crashes are abrupt, which troubles methods that rely on derivatives; because it is simple to repeat exactly; and because every generation leaves a clean snapshot to show.

A run is scored by the distance until time runs out or until the first crash, plus a reward for each metre spent sideways in a corner. **Rewarding drift is a design choice.** Without it, drifting does not appear, as the comparison below shows. What the network discovered is how to do it.

Training, selection and evaluation use different roads:

| Use | Roads |
| --- | --- |
| Training | 240 random |
| Choosing the final generation | 8 others |
| Results | 16 more, plus the mountain in the game |

### Results

<!-- resultados -->

| Driver | Generations | Finished | Average | Crashes per km | Time sideways | The mountain |
| --- | --- | --- | --- | --- | --- | --- |
| Evolved network | 700 | 100% | 68.8 km/h | 0.36 | 19.8% | 2:07.02, 0 crashes |
| Hand-written rule-based driver | no training | 100% | 71.7 km/h | 0.04 | 1.8% | 2:05.14, 0 crashes |
| Evolved network, short training | 300 | 94% | 58.4 km/h | 1.17 | 8.2% | 2:29.09, 1 crash |
| Short training, no drift reward | 300 | 100% | 63.2 km/h | 0.48 | 0.0% | 2:21.60, 2 crashes |
| Short training, linear network | 300 | 100% | 65.5 km/h | 1.71 | 16.1% | 2:14.24, 1 crash |
| Random search, same runs as the short training | 300 | 0% | 30.3 km/h | 13.84 | 1.2% | stopped at 385 m |

The rule-based driver reads the whole map, metre by metre, and works out the speed for each corner. The short-training rows use the same code, 300 generations and one seed each. There is no clear winner among them: with that budget, another seed of the same network reached 67.2 km/h, so luck weighs more than the difference between variants. What the table does support is that random search, with the same number of runs, finishes no road at all, and that the rule-based driver still beats the general network.

### The Mountain Legend

The fastest rival is a separate case and is not in the table. It starts from the final network, loses the drift reward and trains on the actual mountain, scored by run time. Ten families descended from it then fight a tournament, and the winner goes on through long rounds with up to 256 copies per generation. The car is the same as the player's; its advantage is having memorised the road. Its time does not measure generalisation, and nothing guarantees it is the ideal run.

### Explanations

The influence of each sensor uses [integrated gradients](https://arxiv.org/abs/1703.01365), starting from the network's average situation. The parts add up to the difference between the average command and the current one, and a test checks this. Switching a part off holds it at its average value and drives the run again with the full physics.

### Reproducing it

    npm run train         # main training, the Legend, comparisons and export (hours)
    npm run train:main    # main training only

Physics runs at a fixed 1/120 s step, with trigonometry written using only operations that IEEE 754 defines bit by bit, and every random draw is seeded. Results do not depend on the number of cores. `npm test` retrains the first generations and compares the weights bit by bit, then drives the final network down the mountain again. Weights, seeds, curves and checkpoints are in `train/runs/`.

## Physics

The game and the training import the same file, `src/sim/car.js`: a bicycle model with saturating tyres, grip shared between cornering, braking and traction, weight transfer, wheels that lock and spin, an automatic gearbox and a handbrake.

Three simplifications favour playability and apply equally to the player and the network: the steering partly aligns itself with the direction of travel, yaw is damped, and a spinning tyre keeps more lateral force than a real one would.

## Limitations

- The network has no memory and cannot see the other car, so there is no contact in the race.
- It only knows this road width, this car and this level of grip.
- Its pace notes reach 95 m, even around a hairpin. That is an advantage over anyone who only sees what the headlights reach; the map in the corner partly makes up for it.
- Easier rivals are younger generations, so they make strange mistakes rather than human beginner mistakes.
- It needs WebGL 2.

## Security

The site is static: no server, accounts, cookies, analytics or external requests. A content security policy blocks scripts, images and connections from anywhere else. Best times and the network you train stay in your browser's local storage.

## Layout

    src/sim/     physics, track and seeded randomness, no browser code
    src/ai/      sensors, network, evolution and explanations
    src/view/    scenery, cars, effects and sound, all generated in code
    src/app/     screens and languages
    train/       training in Node, evaluation and export
    test/        tests

Three.js (MIT) is in `vendor/`. The Barlow and Dela Gothic One fonts (SIL OFL) are in `assets/fonts/`.
