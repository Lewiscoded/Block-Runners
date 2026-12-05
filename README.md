# Block Runners

A GTA-style open-world hood game built with **three.js**, with online multiplayer.

You can walk around, steal parked cars or jack traffic, run street races, and get chased by the cops. You can also build your own character and hang out with friends in the same city.

**Website:** https://lewiscoded.github.io/Block-Runners/ · **Play solo:** https://lewiscoded.github.io/Block-Runners/client/

## Run it

You need [Node.js](https://nodejs.org) 18 or newer. The server doesn't use any npm packages.

```bash
npm start
```

Then open **http://localhost:3000**.

### Play with friends
- **Same Wi-Fi:** friends open `http://YOUR-PC-IP:3000`. To find your IP, run `ipconfig` on Windows and look for the "IPv4 Address".
- **Over the internet:** host the repo on a Node host that supports WebSockets, such as Render ("Web Service", start command `npm start`). You can also port-forward 3000 on your router.
- If you open `client/index.html` directly or on a static host, the game runs **solo (offline)**.

Up to 16 players. Every player sees the same city. Traffic, pedestrians and cops are simulated separately on each player's machine.

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Move / drive | WASD or arrow keys | Joystick |
| Look around | Mouse (click the game first) | Drag on the screen |
| Sprint / nitro | Shift | SPRINT / NOS |
| Jump / handbrake drift | Space | JUMP / DRIFT |
| Get in / out, jack cars | F | ENTER |
| Horn | H | HORN |
| Lowrider hop | Q | |
| Hood camera | C | |
| Chat | Enter or T | CHAT |
| Time of day | N | |
| Mute | M | |
| Menu / customize | Esc or P | MENU |

**Street races:** drive into the blue **R** marker (it's on the radar). Press R to cancel a race.
**Wanted level:** hitting people, traffic or cops, or jacking cars, raises your stars. Lose the cops for about 9 seconds and you drop a star.

## Project layout

```
server/
  server.js     HTTP static server + multiplayer relay (players, chat, snapshots)
  ws.js         tiny WebSocket implementation (no dependencies)
client/
  index.html    UI markup
  css/style.css UI styles
  js/
    main.js       entry: waits for fonts, loads game.js
    game.js       main loop, player (on foot + driving), menus, camera, collisions
    config.js     map size, spawn point, race route, helpers
    engine.js     renderer, lights, bloom, time of day
    textures.js   all textures painted on canvases (no image files)
    city.js       builds the hood + building collision boxes + parked cars
    cars.js       car models, driving physics, AI steering
    character.js  customizable characters + animations + name tags
    world.js      traffic and pedestrians
    police.js     wanted stars, cop AI, busted
    races.js      street race activity
    network.js    online play: sending your state, drawing other players
    hud.js        radar, cash, stars, health, chat log
    creator.js    character customization panel
    input.js      keyboard, mouse look, touch joystick
    audio.js      synthesized engine, siren, horn
test/
  server.test.js  checks the server end to end (npm test, Node 22+)
```
