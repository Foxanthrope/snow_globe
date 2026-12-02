# Snow Globe

**A snow globe on your desk. Turn the wheel to shake it: the snow swirls the way you turned, then falls slowly and piles up on the roofs, the trees and the letters of your message.**

<p align="center">
  <img src="screenshots/front-chalet@8x.png" alt="Front: a chalet with lit windows between pines at night, snow piled on its roof, on the pines and on the ground" width="576"><br>
  <img src="screenshots/back-christmas@8x.png" alt="Back: MERRY CHRISTMAS in big letters, with snow on top of the letters and on the ground" width="640">
</p>

Category: Art · Five languages · No account · Internet only for the optional real snow

## At a glance

- ❄️ **Shake it**: the wheel throws the snow up, the way you turned it; then it swirls, sways and falls slowly.
- 🏔️ **The snow piles up**: on roofs, pines, the snowman's hat and the ground, a pixel at a time, sliding down steep slopes like real snow. Shake again and the drifts fly back up.
- 🎄 **Four scenes**: the chalet, the Christmas tree (its lights twinkle), the village, the forest.
- 💌 **Your message on the back**: "MERRY CHRISTMAS", "HAPPY NEW YEAR", "HAPPY HOLIDAYS" in your language, or your own words; the snow settles on each letter.
- 🌨️ **Real snow (optional)**: when it snows where you live, it snows in the globe on its own (Open-Meteo, no account).
- 🌍 **Five languages**: English, French, Spanish, German, Italian, accents included ("JOYEUX NOËL").

## Why it works on a BUSY Bar

A snow globe is a small thing you pick up, shake and watch for a moment. The BUSY Bar sits on the desk all day and has a wheel: turning it is the shake. Its two displays give the globe a front and a back, a winter scene on one side and a message on the other, like the inscription on a globe's base. It is something to look at for a few seconds between two tasks, and in December it is a small Christmas decoration.

## The screens

| Screen | Front | Back |
| --- | --- | --- |
| **At rest.** The snow lies on the roofs, the pines and the letters. | ![Front: the chalet at night, snow on its roof and on the pines](screenshots/front-chalet@8x.png) | ![Back: MERRY CHRISTMAS, snow on top of the letters](screenshots/back-christmas@8x.png) |
| **Shaken.** The snow is thrown up and swirls. | ![Front: the village, flakes swirling in the air above the roofs](screenshots/front-shaken@8x.png) | ![Back: flakes in the air around the letters](screenshots/back-shaken@8x.png) |
| **Real snow.** It snows outside, so it snows in the globe. | ![Front: the Christmas tree with coloured lights and a snowman, snow falling](screenshots/front-tree@8x.png) | ![Back: It's snowing in Paris at the top, snow falling on the letters](screenshots/back-snowing@8x.png) |
| **Another scene, another message.** | ![Front: a forest of pines around a cabin with a lit window](screenshots/front-forest@8x.png) | ![Back: HAPPY NEW YEAR under the snow](screenshots/back-newyear@8x.png) |

## How to use it

1. Start the app: a little snow falls, as when a globe is set down.
2. Turn the wheel to shake the globe, to the left or to the right, gently or hard.
3. Press OK for the next scene. Press START for a snowfall; hold START to clear the snow.

## Controls

- **Wheel**: shake the globe (the snow goes the way you turned).
- **OK**: the next scene.
- **START**: a snowfall. **Hold START**: clear all the snow.
- **BACK**: quit. The snow lying is kept for next time.

## Settings

| Setting | |
| --- | --- |
| Language | English (default), French, Spanish, German, Italian. |
| Scene in the globe | The chalet (default), the Christmas tree, the village, the forest. OK changes it too. |
| Message on the back | Merry Christmas (default), Happy New Year or Happy holidays, in the app's language, or your own text. |
| My own text | Up to 40 characters, accents included ("Let it snow!" by default). |
| Amount of snow | Light, normal (default) or heavy. |
| Snow in the globe when it really snows outside | Off by default. |
| Your city | 31 cities, or "My position" to use the position below. |
| My position | Latitude and longitude, e.g. `48.85, 2.35`. |
| Demo | Pretend it is snowing outside (to show the real snow without waiting for winter). |

## How it is made

The BUSY Bar's JavaScript engine is slow, so each display is one picture kept as rows of text, one character per pixel. A flake landing or taking off changes one character of one row, never the whole picture. The front is drawn up to 10 times a second; the back, larger and grey, about 3 times a second, and only the bands of rows that changed are sent. When nothing moves, nothing is drawn. If the bar falls behind, the app uses fewer flakes.

The physics is whole numbers only (`src/snow.ts`): positions in sixteenths of a pixel, gravity, a sway per flake, near and far flakes, the swirl of a shake, bounces off the glass, and snow that piles up column by column and slides off steep slopes. The scenes are drawn pixel by pixel in [`tools/scenes.py`](tools/scenes.py). The message is written in a small pixel font with accents (`src/pixfont.ts`).

## Privacy

Without the real snow, nothing leaves the bar. With it, the bar asks [Open-Meteo](https://open-meteo.com) for the weather at your city's position (or the position you typed) every 15 minutes; nothing else is sent. Only the scene and the snow lying are kept on the bar.

## Build and tests

Made with the BUSY Bar Emulator and its official TypeScript template. Source in [`src/`](src): the app in `main.ts`, the snow in `snow.ts`, the scenes in `scenes.ts`, the back's message in `message.ts`, the weather in `weather.ts`, the texts in `texts.ts`; settings in [`src/appmeta/settings.json`](src/appmeta/settings.json).

The tests run the whole app on a simulated BUSY Bar (fake display, buttons, clock, network and storage): `python3 tools/build.py && npx tsx tests/run.ts`.

## License

MIT, see [LICENSE](LICENSE).
