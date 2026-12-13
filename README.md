# Orbit

Orbit is a 12-second black hole film and an interactive camera. Blender and Astra rendered the images on a Mac.

![Light from the far side of the disk bends above and below the shadow.](site/media/poster.jpg)

## Watch and explore

Visit [Orbit](https://orbit-astra.vercel.app/) or open [site/index.html](site/index.html) locally. Keep the media folder beside the page.

Move your mouse to steer the film. Drag up or down to cross the disk. On a phone, swipe sideways. The camera shows one instant from 221 angles. Select Resume film to continue from your original position.

Scroll down to read how the film was made. Select a part of the disk to highlight it. Turn on the full Doppler effect to see the approaching gas brighten.

| Control | Action |
| --- | --- |
| Space | Play or pause the film |
| M | Turn sound on or off |
| Arrow keys | Change the camera angle |
| R | Reset the camera |
| E | Look along the disk or resume the film |
| Escape | Leave the camera view |
| F | Toggle full screen on supported browsers |

## Host the site

Set the Vercel root directory to `site`. Choose the **Other** preset. Leave the build command and output directory at their defaults. The site uses static files and needs no server code, package installation or environment variables.

The film starts at 1080p. The player loads 4K and sound on request. It selects a smaller camera file for small touchscreens and slow connections. The camera files load when you enter Explore.

## How the image works

The renderer traces light backward from the camera around a spinning black hole. Gravity bends the light from the far side of the disk. You see that light above and below the shadow.

The renderer uses the [Kerr geometry](https://arxiv.org/abs/1502.03808) and a [disk model by Page and Thorne](https://doi.org/10.1086/152990). The gas texture and stars come from mathematical patterns. The film uses an artistic model for the gas motion and color.
