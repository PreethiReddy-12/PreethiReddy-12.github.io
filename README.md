# Preethi A R — Portfolio

Personal portfolio of Preethi A R, an aspiring QA engineer and software developer from Bengaluru, India.

A single static page (`index.html`) with no build step. It includes:

- Projects with links to their GitHub repositories, filterable by category and skill
- A playground with a mini task-manager app, a demo test run and an interactive terminal
- Dark / light themes and several colour moods
- A contact form that opens Gmail, Outlook.com or the visitor's email app

## Run locally

Open `index.html` in any browser.

## Contact

- Email: preethiaraiml2026@gmail.com
- LinkedIn: [linkedin.com/in/preethiar1226](https://www.linkedin.com/in/preethiar1226)
- GitHub: [github.com/PreethiReddy-12](https://github.com/PreethiReddy-12)

## Preethi's World (3D explorable portfolio)

`world.html` is a small 3D town you can walk around: a welcome plaza, the college campus, an internship avenue, a technology park, a project exhibition, cafés and a contact garden. It reads all of its text from `index.html` at runtime, so editing the classic page updates the world too. A few extra facts that only appear on the résumé (certifications, NSS activity, AI skills) are kept in `src/game/content.js` under `FROM_CV`.

- Controls: WASD / arrows to walk, Shift to run, Space to jump, drag to look, E to interact, M or Esc for the map and menu. On phones there's a joystick and buttons.
- The Electrobtech, PocketPlans and MindMatrix offices read their details from the Journey timeline in `index.html`, and their projects from project cards marked `data-intern="..."`.
- Graphics adapt automatically (low / mid / high, also in the menu). Devices without WebGL, or running a software GPU, are offered the classic page instead.

Build (needs Node.js):

```
npm install
npm run build        # builds js/world.min.js and js/game.min.js
```

Source: `src/game/` (the world) and `src/world/` (the avatar and the 3D layer of the classic page).

**Also in the world**
- **Time of day follows the visitor's clock**: day until 5 PM, sunset 5 to 7 PM, night with stars, moon and lit lamps 7 PM to 6 AM. Press **T** or the sky button to cycle auto, day, sunset and night.
- **Why hire me?** is a table in the Café Corner. She sits down and makes her case. Every point is pulled from `index.html`.
- **Shortcuts**: the bottom bar (or the ⚡ button on phones) and keys **1 to 7** open Why hire me, Experience, Skills, Projects, Education and Contact, and download the CV.
- **Jimmy** the dog follows her, sits when she stops and says his lines from the `petLines` list in `index.html`. Press **E** near him to pet him.
- **Mahatma Vidyalaya (Class X)** and **Krupanidhi PU College (Class XII)** stand outside the Oxford campus, west and east. Their details come from the Journey timeline.
- **Click to open**: click or tap any sign, screen, kiosk or building, or Jimmy. Project cards, repo cards and hobby cards inside panels are clickable too. The "All repos" kiosk lists every public GitHub repository live.
- **Hobbies**: Preethi's garden (water it), a freelance web development desk, the camera and the notebook, all in the Café Corner. Key **8** opens Hobbies.
- `preethi-3d.webp` is the portrait used on the title card and in the café panel.
