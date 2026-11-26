# Hero footballer: from photo to particle formation

The landing page's hero figure is sampled from the supplied photograph, but the photo is never shipped. These scripts turn it into the silhouette grid in `src/components/sites/scoutra/heroPlayer.ts`.

Run them from a scratch folder that holds the photo as `src.jpg` (macOS 14+, Python 3 with NumPy, SciPy and Pillow):

```bash
swiftc -O segment.swift -o seg && ./seg src.jpg   # Apple Vision foreground mask → fg_1.png (player + ball)
python3 classify.py                               # kit / skin / hair / boots regions inside the mask → cls.npy
python3 encode.py                                 # contour lines, ball panels, ink-spread erosion → player.json
```

Then copy `w`, `h`, `rle`, `head` and `ball` from `player.json` into `heroPlayer.ts`.

**What the grid encodes:**
- `0` is outside the figure.
- `1` is ink.
- `2` is an internal contour (kit against skin, sock tops, boots, hairline) or a ball panel. These cells print as holes in the ink.

The silhouette is eroded by 4 px so that, after the engine's ink spread, the printed edge lands on the photo's edge and the gaps between the legs and between fist and chest stay open.
