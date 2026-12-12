# Orbit

Orbit is a 12-second black hole film and an interactive camera. Blender and Astra rendered the images on a Mac.

![Light from the far side of the disk bends above and below the shadow.](site/media/poster.jpg)

## Watch and explore

Open [site/index.html](site/index.html) in a browser. Keep the media folder beside the page.

Drag up or down to cross the disk. Drag sideways to roll the camera. The camera shows the same instant from different angles. Select **Play film** to return to the animation.

In **About**, turn on the full Doppler effect. Gas on the left moves toward the camera and looks brighter. The film reduces that difference so you can see both arcs.

| Control | Action |
| --- | --- |
| Space | Play or pause the film |
| M | Turn sound on or off |
| Arrow keys | Change the camera angle |
| R | Reset the camera |
| Escape | Leave the camera view or close the dialog |
| F | Toggle full screen on supported browsers |

## Host the site

Set the Vercel root directory to `site`. Choose the **Other** preset. Leave the build command and output directory at their defaults. The site uses static files and needs no server code, package installation or environment variables.

The player loads the camera views when you enter the interactive mode. It plays the original score when you turn on sound.

## How the image works

The renderer traces light backward from the camera around a spinning black hole. Gravity bends the light from the far side of the disk. You see that light above and below the shadow.

The renderer uses the [Kerr geometry](https://arxiv.org/abs/1502.03808) and a [disk model by Page and Thorne](https://articles.adsabs.harvard.edu/pdf/1974ApJ...191..499P). The gas texture and stars come from mathematical patterns. The film uses an artistic model for the gas motion and color.
