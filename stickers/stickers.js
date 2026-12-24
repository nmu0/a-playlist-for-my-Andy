// To add a sticker: put the picture in this folder, then copy one of the lines below and change it.
//   on    "window" sticks it to the playlist window, "scene" sticks it to the landscape
//   x, y  where its middle sits, from 0 (left or top) to 100 (right or bottom). Past 0 or 100 hangs off the edge
//   size  how wide it is     turn  how tilted it is
//   phone where it goes on a phone. Leave it out and the sticker only shows on laptops
//
// Easier way: open the page with ?arrange on the end of the address, drag the stickers around,
// press "copy sticker layout", and paste over everything below.

window.STICKERS = [
  { file: "cat.png",       on: "window", x: 80,  y: -5.4, size: 104, turn: 0,   phone: { x: 84, y: -10, size: 66 } },
  { file: "sparkle.png",   on: "window", x: 100, y: 9,    size: 84,  turn: 10,  phone: { x: 95, y: 17, size: 50 } },
  { file: "lily.png",      on: "window", x: -8,  y: 86,   size: 136, turn: -16 },
  { file: "orange.png",    on: "window", x: 103, y: 92,   size: 84,   turn: 12 },
  { file: "butterfly.png", on: "scene",  x: 73,  y: 14,   size: 104, turn: 8,   phone: { x: 72, y: 17, size: 54 } },
  { file: "cassette.png",  on: "scene",  x: 12,  y: 90,   size: 148, turn: -9 },
  { file: "goldfish.png",  on: "scene",  x: 7,   y: 47,   size: 92,  turn: -6 }
];
