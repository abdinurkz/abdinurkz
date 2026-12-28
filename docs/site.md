# How the site works

A personal site told as one walk across the steppe, from sunset to sunrise. Nur, a small traveller with a lantern, lights a fire at every place Abdinur has worked, shows two projects inside a yurt, looks up at the stars, and arrives at an apple tree in bloom.

Next.js, React and TypeScript, with a hand-made three.js world and an original score. All text is set in Rubik.

## Run it

```sh
npm install
npm run dev
```

Node 22.18 or newer is needed. `npm run build` makes the production site, and `npm run lint` and `npm run typecheck` check the code.

## Change the words, the companies and the projects

Everything the site says is in [`src/content/story.ts`](../src/content/story.ts). Add a company there and a new fire appears on the road, with its banner, its chapter and its light on the progress road. Up to seven fires fit.

A company can have a scene beside its fire:

| `sight` | What stands there |
| --- | --- |
| `lanterns` | A crowd that sends up paper lanterns |
| `caravan` | Wind-up camels that walk through four gates |
| `cinema` | A film on a phone as tall as a house |
| `stones` | Papers carved in stone, and a seal that signs them |
| `signal` | A video call between two fires |

Without a `sight`, the fire stands alone.

## How it works

- The page is ordinary HTML that scrolls. [`Journey`](../src/stage/Journey.ts) turns the scroll position into one number, the place in the story, and moves it for the keys and for the Play button.
- [`Director`](../src/world/director.ts) turns that number into Nur’s place and pose, the hour of the night and a camera, for wide and for tall windows.
- [`World`](../src/world/World.ts) draws the scene. Before the walk starts it measures how fast the device is, and it draws less if frames come too slowly on the way.
- [`Sound`](../src/audio/Sound.ts) plays the music after a click. Five parts of one score loop together and fade with the story. When the story plays by itself, every fire catches on the first beat of a bar.
- Browsers that can’t draw the world, and readers who ask for less motion, get a picture of each chapter with the same words.

## Make the models, the music and the pictures again

The files in `public` are ready to use. These scripts made them:

- `npm run model` sculpts Nur, the letters and the toys from code in `scripts/model`.
- `python scripts/music/score.py <soundfont.sf2>` writes the score and renders its five parts. The notes at the top of the file list what it needs. The published files use the [MuseScore General](https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/) soundfont, which has the MIT licence.
- `npm run stills` photographs every chapter of a running site. Run it after a change to a scene.
