# Chrome extension

Source for the Saregama Carvaan Songs Chrome extension (Manifest V3). The popup
shows the same 3D radio and player as the website.

- `popup.html`, `popup.css`, `popup.js`: the popup itself.
- `offscreen.html`, `offscreen.js`: a hidden page that plays the MP3, so the
  music keeps going after the popup closes. It needs the `offscreen`
  permission and Chrome 116 or later.
- `player-proxy.js`: lets the popup's player controls drive the hidden page.
- `vendor/`: three.js 0.170.0 and Font Awesome 5.14.0 (solid icons), bundled
  because extensions can't load code from a CDN.
- The player code (`js/deck.js`, `js/tracks.js`, `js/recorder3d.js`) and the MP3
  are copied in from the website when you build.

Build the zip to upload to the Chrome Web Store:

    python3 tools/build_extension.py

To try it, unzip the result and use "Load unpacked" on chrome://extensions.
