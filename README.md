# SystemScribble

Explain software systems in seconds.

**[Try it](https://systemscribble.com)** · **[Watch the 90-second demo](https://youtu.be/HUvH4oMQQXQ)**

Draw a rough box, database, queue or arrow with your mouse, and it cleans itself up while you keep talking. Your handwriting stays exactly as you wrote it.

- **Draw** to start. Shapes straighten and arrows connect.
- **Double-click** to type. The text sizes itself.
- **Pick a suggestion** to turn a box into a database, queue, load balancer, table or grid.
- **Press Tab** to fill a grid or table from the keyboard.
- **Circle the mouse** to point at something.

The board starts blank every time, and **Reopen last drawing** brings back what you drew before. It is kept only in your browser, never sent anywhere, and **Clear** removes it.

Created by [Scott Yoon](https://github.com/scottyoon221).

## Run it

There is nothing to install or build. Serve the folder and open it:

```bash
python3 -m http.server 8437
```

Then go to http://localhost:8437.

## What's inside

| File | What it does |
|---|---|
| `index.html` | The page, its styles and the Manual |
| `app.js` | Drawing, typing, selecting, erasing and zooming |
| `recognizer.js` | Turns rough strokes into clean shapes |
| `model.js` | The trained shape recognizer |
| `train/` | Scripts that train and test the recognizer |
| `video/` | Scripts that record the demo video |
| `fonts/` | Figtree, under the SIL Open Font License (`fonts/OFL.txt`) |

## License

Copyright (C) 2027 Scott Yoon

The code is free software under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). You can use, change and share it. If you run a modified version as a website, you must offer its users your source code under the same license.

The Figtree font files have their own license, in `fonts/OFL.txt`. The code license doesn't cover the SystemScribble name or logo.

## Contact

contact@systemscribble.com
